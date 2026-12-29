import catalogJson from './catalog.json';
import { CONTENT_VERSION } from './manifest';
import { validateCatalog } from './validate';
import type { ContentCatalog } from './manifest';

export function loadBundledCatalog(maxSchemaVersion: number): ContentCatalog {
  return validateCatalog(catalogJson, {
    contentVersion: CONTENT_VERSION,
    maxSchemaVersion,
  });
}
