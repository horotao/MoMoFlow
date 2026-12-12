import { depthMapId } from '../components/technique/depthMap.ts';
import { internalTextSteps } from '../components/technique/model.ts';
import { normalMapId } from '../components/technique/normalMap.ts';
import { isCharacterLock } from '../components/technique/outputModels.ts';
import { techniqueSunburstDefaults, techniqueTextDefaults } from '../components/technique/techniqueLibrary.ts';
import { changeComposerChannel, composerModelId } from '../nodes/imageComposerSettings.ts';
import { swapBackgroundId } from '../nodes/swapBackgroundExample.ts';
import type { TechniqueData } from '../nodes/technique.ts';
import { isCanvasImageNode, isImportedCanvasImage } from '../nodes/types.ts';

// Both canvas instances and saved library entries embed a copy of the recipe.
// Upgrade only the old presets, once, so users can select them again afterwards.
export function migrateTechniqueDefaults(data: TechniqueData) {
  if (data.generationDefaultsVersion) return;
  const map = data.techniqueId === depthMapId || data.techniqueId === normalMapId;
  const swap = data.techniqueId === swapBackgroundId;
  const character = isCharacterLock(data);
  if (!map && !swap && !character) return;

  if (map || swap) {
    for (const { data: { textComposer } } of internalTextSteps(data)) {
      const { modelIds } = textComposer.selection;
      if (modelIds.length === 1 && modelIds[0] === 'gpt-6.1-terra' &&
          (textComposer.reasoningEffort ?? 'low') === (map ? 'medium' : 'low')) {
        Object.assign(textComposer, techniqueTextDefaults());
      }
    }
  }

  for (const node of data.graph.nodes) {
    if (!isCanvasImageNode(node) || isImportedCanvasImage(node) || node.data.inpaint ||
        data.inputs.some(input => input.id === node.id)) continue;
    // Character Lock generates two front views before the six output angles.
    if (!character && !data.outputs.some(output => output.id === node.id)) continue;
    const image = node.data;
    const model = composerModelId(image);
    if (map && model === 'nano-banana-3') {
      const settings = image.composer.modelSettings?.[model];
      if (settings?.resolution === '2K') settings.resolution = '1K';
    } else if (!map && model === 'gpt-image-2-6' && image.provider === 'openai' && !image.channelModel) {
      Object.assign(image, changeComposerChannel(image, techniqueSunburstDefaults.channelModel));
    }
  }
  data.generationDefaultsVersion = 1;
}
