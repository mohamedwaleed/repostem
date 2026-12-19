import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  autoMigrateMode,
  createConfigFile,
  getAllIgnorePatterns,
  getConfig,
  getMode,
  isPersistenceConfigured,
  loadConfig,
  updateConfigFile,
} from '../config-loader';
import {
  existsSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync,
} from 'fs';
import { tmpdir } from 'os';
import path from 'path';

describe('Config Loader', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = mkdtempSync(path.join(tmpdir(), 'repostem-config-'));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(testDir, { recursive: true, force: true });
  });

  describe('repository mode', () => {
    const storage = { storage_type: 'sqlite', storage_path: 'data.db' };
    let primary: string;
    let fallback: string;

    beforeEach(() => {
      primary = path.join(testDir, '.repostem.json');
      fallback = path.join(testDir, 'repostem.config.json');
    });

    it('leaves a missing configuration uninitialized', () => {
      expect(getMode(testDir)).toBeNull();
      expect(isPersistenceConfigured(testDir)).toBe(false);
      autoMigrateMode(testDir);
      expect(existsSync(primary)).toBe(false);
      expect(existsSync(fallback)).toBe(false);
    });

    it.each([
      [storage, 'db'],
      [{ ...storage, repo_id: 'abc' }, 'db'],
      [{ mode: 'local', ignore: ['tmp'] }, 'local'],
      [{ ...storage, mode: 'local' }, 'local'],
      [{ mode: 'db' }, 'db'],
      [{ ...storage, mode: 'server' }, 'server'],
      [{ ignore: ['tmp'] }, null],
      [{ storage_type: 'sqlite' }, null],
      [{ storage_path: 'data.db' }, null],
    ])('resolves %j without writing', (config, mode) => {
      const content = JSON.stringify(config);
      writeFileSync(primary, content);
      utimesSync(primary, 1, 1);
      expect(getMode(testDir)).toBe(mode);
      expect(isPersistenceConfigured(testDir)).toBe(mode === 'db');
      expect(readFileSync(primary, 'utf-8')).toBe(content);
      expect(statSync(primary).mtimeMs).toBe(1000);
    });

    it('round-trips mode and replaces it only when requested', () => {
      createConfigFile(testDir, { mode: 'local' });
      expect(getConfig(testDir).mode).toBe('local');
      updateConfigFile(testDir, { ignore: ['tmp'] });
      expect(getMode(testDir)).toBe('local');
      updateConfigFile(testDir, { mode: 'server' });
      expect(getMode(testDir)).toBe('server');
    });

    it('silently migrates only the primary file once and preserves all fields', () => {
      const legacy = { ...storage, ignore: ['tmp'], custom: { enabled: false } };
      writeFileSync(primary, JSON.stringify(legacy));
      writeFileSync(fallback, JSON.stringify(storage));
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(method =>
        vi.spyOn(console, method)
      );

      autoMigrateMode(testDir);
      expect(JSON.parse(readFileSync(primary, 'utf-8'))).toEqual({ ...legacy, mode: 'db' });
      utimesSync(primary, 1, 1);
      autoMigrateMode(testDir);
      expect(statSync(primary).mtimeMs).toBe(1000);
      expect(readFileSync(fallback, 'utf-8')).toBe(JSON.stringify(storage));
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    });

    it('migrates the fallback file in place', () => {
      writeFileSync(fallback, JSON.stringify(storage));
      autoMigrateMode(testDir);
      expect(getConfig(testDir).mode).toBe('db');
      expect(existsSync(primary)).toBe(false);
    });

    it.each([
      '{broken',
      'null',
      JSON.stringify({ ...storage, mode: 'local' }),
      JSON.stringify({ ignore: ['tmp'] }),
      JSON.stringify({ storage_type: 'sqlite' }),
    ])('skips migration for %s', content => {
      writeFileSync(primary, content);
      utimesSync(primary, 1, 1);
      autoMigrateMode(testDir);
      expect(readFileSync(primary, 'utf-8')).toBe(content);
      expect(statSync(primary).mtimeMs).toBe(1000);
    });
  });

  describe('loadConfig', () => {
    it('should return default config when no config file exists', () => {
      const config = loadConfig(testDir);
      
      expect(config.respectGitignore).toBe(true);
      expect(config.ignore).toEqual([]);
    });

    it('should load config from .repostem.json', () => {
      const configPath = path.join(testDir, '.repostem.json');
      writeFileSync(configPath, JSON.stringify({
        ignore: ['legacy/**', 'scripts/**'],
        respectGitignore: false
      }));

      const config = loadConfig(testDir);
      
      expect(config.respectGitignore).toBe(false);
      expect(config.ignore).toEqual(['legacy/**', 'scripts/**']);
    });

    it('should load config from repostem.config.json', () => {
      const configPath = path.join(testDir, 'repostem.config.json');
      writeFileSync(configPath, JSON.stringify({
        ignore: ['temp/**'],
        respectGitignore: true
      }));

      const config = loadConfig(testDir);
      
      expect(config.respectGitignore).toBe(true);
      expect(config.ignore).toEqual(['temp/**']);
    });
  });

  describe('getAllIgnorePatterns', () => {
    it('should include default patterns', () => {
      const patterns = getAllIgnorePatterns(testDir);
      
      expect(patterns).toContain('node_modules/**');
      expect(patterns).toContain('.git/**');
      expect(patterns).toContain('dist/**');
    });

    it('should merge custom patterns with defaults', () => {
      const configPath = path.join(testDir, '.repostem.json');
      writeFileSync(configPath, JSON.stringify({
        ignore: ['custom/**']
      }));

      const patterns = getAllIgnorePatterns(testDir);
      
      expect(patterns).toContain('node_modules/**');
      expect(patterns).toContain('custom/**');
    });

    it('should include gitignore patterns when respectGitignore is true', () => {
      const gitignorePath = path.join(testDir, '.gitignore');
      writeFileSync(gitignorePath, 'build/\n*.log\n# comment\n\ntemp/');

      const patterns = getAllIgnorePatterns(testDir);
      
      expect(patterns).toContain('build/');
      expect(patterns).toContain('*.log');
      expect(patterns).toContain('temp/');
      expect(patterns).not.toContain('# comment');
      expect(patterns).not.toContain('');
    });
  });
});
