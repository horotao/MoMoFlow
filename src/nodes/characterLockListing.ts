import type { TechniqueData, TechniqueSourceGraph } from './technique.ts';

export const characterLockListing = {
  name: '角色锁定',
  description: '一张角色图，生成三个头像角度和三个全身角度。',
};

// Templates, instances and editable sources each store a copy of the original listing.
export function migrateCharacterLockListing(item: TechniqueData | TechniqueSourceGraph) {
  const listing = 'listing' in item ? item.listing : item;
  const legacyName = 'Character Lock';
  if (listing.name !== legacyName) return;

  const { name, description } = characterLockListing;
  if (listing.description === description + '改编自 FLORA · DJ Kim。') listing.description = description;
  if (item.techniqueId !== 'character-lock' && listing.description !== description) return;

  listing.name = name;
  if ('label' in item && item.label === legacyName) item.label = name;
  if ('listing' in item && item.name === legacyName) item.name = name;
}
