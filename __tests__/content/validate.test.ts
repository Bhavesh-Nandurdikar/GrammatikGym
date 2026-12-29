import { loadBundledCatalog } from '../../src/content/load';
import { CONTENT_ID_PATTERN, CONTENT_VERSION } from '../../src/content/manifest';
import { ContentValidationError, validateCatalog } from '../../src/content/validate';
import { VERSION_ONE_ITEMS, createCatalog } from '../helpers/contentCatalogs';

describe('content catalogue validation', () => {
  it('accepts the bundled production catalogue', () => {
    const catalog = loadBundledCatalog(4);
    expect(catalog.contentVersion).toBe(CONTENT_VERSION);
    expect(catalog.items.map((item) => item.id)).toEqual(VERSION_ONE_ITEMS.map((item) => item.id));
    expect(catalog.items.every((item) => CONTENT_ID_PATTERN.test(item.id))).toBe(true);
  });

  it('accepts stable identifiers that contain hyphens', () => {
    expect(CONTENT_ID_PATTERN.test('vocab.der-tisch')).toBe(true);
    expect(CONTENT_ID_PATTERN.test('grammar.definite-articles')).toBe(true);
  });

  it('rejects duplicate identifiers', () => {
    expect(() =>
      validateCatalog(
        createCatalog(1, [VERSION_ONE_ITEMS[0]!, { ...VERSION_ONE_ITEMS[0]!, title: 'duplicate' }]),
        { contentVersion: 1, maxSchemaVersion: 4 },
      ),
    ).toThrow(ContentValidationError);
  });

  it('rejects invalid identifiers', () => {
    expect(() =>
      validateCatalog(createCatalog(1, [{ ...VERSION_ONE_ITEMS[0]!, id: 'Vocab Tisch' }]), {
        contentVersion: 1,
        maxSchemaVersion: 4,
      }),
    ).toThrow(ContentValidationError);
  });

  it('rejects a mismatched content version', () => {
    expect(() =>
      validateCatalog(createCatalog(2, VERSION_ONE_ITEMS), {
        contentVersion: 1,
        maxSchemaVersion: 4,
      }),
    ).toThrow(ContentValidationError);
  });

  it('rejects content that requires a newer schema', () => {
    expect(() =>
      validateCatalog(createCatalog(1, VERSION_ONE_ITEMS, 5), {
        contentVersion: 1,
        maxSchemaVersion: 4,
      }),
    ).toThrow(ContentValidationError);
  });

  it('rejects unknown manifest fields', () => {
    expect(() =>
      validateCatalog(
        { ...createCatalog(1, VERSION_ONE_ITEMS), extra: true },
        { contentVersion: 1, maxSchemaVersion: 4 },
      ),
    ).toThrow(ContentValidationError);
  });
});
