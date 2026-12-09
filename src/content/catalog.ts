import campaignJson from '../../content/campaign_catalog.json';
import questJson from '../../content/quest_catalog.json';
import { validateCatalogs, type Catalog } from '../domain/catalog';

let cached: Catalog | null = null;

/** Loads and validates the bundled, versioned seed catalogs. Throws on invalid content. */
export function getCatalog(): Catalog {
  if (cached) return cached;
  const result = validateCatalogs(questJson, campaignJson);
  if (!result.ok || !result.catalog) {
    throw new Error(`Invalid bundled content:\n${result.issues.join('\n')}`);
  }
  cached = result.catalog;
  return cached;
}

export const CATALOG_VERSION = `quests-v${questJson.schema_version}/campaigns-v${campaignJson.schema_version}`;
