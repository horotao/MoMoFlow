import { swapBackgroundId } from '../../nodes/swapBackgroundExample.ts';
import { isTechnique, type TechniqueData } from '../../nodes/technique.ts';
import { isCanvasImageNode, type AppNode } from '../../nodes/types.ts';
import { internalTextSteps, isPerceptionMap } from './model.ts';
import { isCharacterLock, routingFields, textStepFields } from './outputModels.ts';
import { applyNodeSetting, orderedFields, settingFor, sharedRoutingSteps } from './outputSettings.ts';

type Preferences = { runCount: number; steps: Record<string, Record<string, string>> };
const storageKey = (id: string) => 'momoflow-technique-preset-v1:' + id;

export function techniqueRunCount(value: unknown) {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 10 ? value : 1;
}

// Factory templates recreate their node IDs. Custom recipes keep their IDs even
// when the builder reorders steps or removes a previously exposed control.
function preferenceFields(data: TechniqueData) {
  const builtIn = isPerceptionMap(data.techniqueId) || data.techniqueId === swapBackgroundId || isCharacterLock(data);
  const fields = new Map<string, { key: string; labels: string[] }>();
  function add(id: string, role: string, index: number, labels: string[]) {
    fields.set(id, { key: role + '/' + (builtIn ? index : id), labels });
  }
  internalTextSteps(data).forEach((node, i) => add(node.id, 'internal', i, textStepFields));
  data.outputs.forEach((slot, i) => add(slot.id, slot.kind, i, orderedFields(slot.enabled)));
  for (const label of routingFields) {
    sharedRoutingSteps(data, label).forEach((id, i) => {
      const step = fields.get(id);
      if (step) step.labels.push(label);
      else add(id, 'front', i, [label]);
    });
  }
  return fields;
}

function readPreferences(id: string): Preferences | undefined {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(storageKey(id)) ?? 'null');
    if (saved?.steps && typeof saved.steps === 'object' && !Array.isArray(saved.steps)) return saved;
  } catch { /* Invalid or unavailable storage leaves the recipe defaults intact. */ }
}

export function rememberTechniqueSettings(id: string, data: TechniqueData, reason: 'generated' | 'selection') {
  const key = data.techniqueId ?? id;
  const previous = readPreferences(key);
  if (reason === 'selection' && !previous && !data.runs?.some(run => run.status === 'done')) return;
  const fields = preferenceFields(data);
  const steps: Preferences['steps'] = {};
  for (const node of data.graph.nodes) {
    const step = fields.get(node.id);
    if (!step) continue;
    const values: Record<string, string> = {};
    for (const label of step.labels) {
      const setting = settingFor(node, label);
      if (!setting) continue;
      if (label === '宽高比' && isCanvasImageNode(node) && node.data.composer.followReferenceRatio) {
        const ratio = previous?.steps[step.key]?.[label];
        if (ratio && setting.choices.includes(ratio)) values[label] = ratio;
      } else values[label] = setting.value;
    }
    steps[step.key] = values;
  }
  try {
    const saved: Preferences = { runCount: techniqueRunCount(data.runCount), steps };
    globalThis.localStorage?.setItem(storageKey(key), JSON.stringify(saved));
  } catch { /* Storage failures must not interrupt edits or a completed generation. */ }
}

// Apply only to a newly inserted copy. Re-evaluate each field after the model
// and channel, which can change the valid ratios, resolutions and effort levels.
export function restoreTechniqueSettings(id: string, data: TechniqueData) {
  const saved = readPreferences(data.techniqueId ?? id);
  if (!saved) return;
  data.runCount = techniqueRunCount(saved.runCount);
  const fields = preferenceFields(data);
  data.graph.nodes = data.graph.nodes.map(node => {
    const step = fields.get(node.id);
    if (!step) return node;
    const values = saved.steps[step.key];
    // An OpenAI resolution change can turn auto sizing into a square. Restore
    // the user's chosen ratio last so it takes precedence over that adjustment.
    const labels = step.labels.filter(label => label !== '宽高比');
    if (step.labels.includes('宽高比')) labels.push('宽高比');
    for (const label of labels) {
      const value = values?.[label];
      if (typeof value === 'string') node = applyNodeSetting(node, label, value);
    }
    return node;
  });
}

// Older projects can already have successful runs but no saved preference.
export function seedTechniqueSettings(nodes: AppNode[]) {
  const latest = new Map<string, { startedAt: number; data: TechniqueData }>();
  for (const node of nodes) {
    if (!isTechnique(node)) continue;
    const key = node.data.techniqueId ?? node.id;
    for (const run of node.data.runs ?? []) {
      if (run.status === 'done' && run.startedAt > (latest.get(key)?.startedAt ?? -1))
        latest.set(key, { startedAt: run.startedAt, data: node.data });
    }
  }
  for (const [key, { data }] of latest) {
    if (!readPreferences(key)) rememberTechniqueSettings(key, data, 'generated');
  }
}
