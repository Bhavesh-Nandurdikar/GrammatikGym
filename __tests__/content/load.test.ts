import { readFileSync } from 'node:fs';
import { join } from 'node:path';

describe('bundled catalogue loading', () => {
  it('loads catalog.json only when an import is required', () => {
    const loadSource = readFileSync(join(__dirname, '../../src/content/load.ts'), 'utf8');

    expect(loadSource).not.toMatch(/import\s+catalogJson\s+from\s+['"]\.\/catalog\.json['"]/);
    expect(loadSource).toMatch(/require\(['"]\.\/catalog\.json['"]\)/);
  });
});
