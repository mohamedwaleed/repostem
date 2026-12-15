import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { loadConfig, getAllIgnorePatterns, getMode, updateConfigFile } from '../config-loader';
import { initializeRepo } from '../../application/init-service';
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'fs';
import path from 'path';

describe('Config Loader', () => {
  const testDir = path.join(__dirname, 'test-repo');

  beforeEach(() => {
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true, force: true });
    }
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true, force: true });
    }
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

  describe('repository mode', () => {
    it('writes a fresh local config and keeps its mode on updates', () => {
      const configPath = updateConfigFile(testDir, { mode: 'local', respectGitignore: false });
      const expected = { mode: 'local', respectGitignore: false, ignore: [] };
      expect(JSON.parse(readFileSync(configPath, 'utf8'))).toStrictEqual(expected);
      expect(loadConfig(testDir)).toEqual(expected);

      updateConfigFile(testDir, { ignore: ['generated/**'] });
      expect(getMode(testDir)).toBe('local');
      expect(loadConfig(testDir).respectGitignore).toBe(false);
    });

    it('removes database keys and preserves ignore settings when switching to local', async () => {
      const settings = { ignore: ['generated/**'], respectGitignore: false };
      const configPath = updateConfigFile(testDir, {
        mode: 'db',
        storage_type: 'sqlite',
        storage_path: 'repo.db',
        repo_id: 'old-id',
        ...settings
      });
      expect(loadConfig(testDir).mode).toBe('db');

      const result = await initializeRepo(testDir, { mode: 'local' });
      const expected = { mode: 'local', ...settings };
      expect(JSON.parse(readFileSync(configPath, 'utf8'))).toStrictEqual(expected);
      expect(loadConfig(testDir)).toEqual(expected);
      expect(result.config).toEqual(expected);
    });

    it('infers legacy db mode only with both storage fields and prefers explicit modes', () => {
      expect(getMode(testDir)).toBeNull();
      updateConfigFile(testDir, { storage_type: 'sqlite' });
      expect(getMode(testDir)).toBeNull();
      updateConfigFile(testDir, { storage_path: 'repo.db' });
      expect(getMode(testDir)).toBe('db');
      updateConfigFile(testDir, { mode: 'local' });
      expect(getMode(testDir)).toBe('local');
      updateConfigFile(testDir, { mode: 'server' });
      expect(getMode(testDir)).toBe('server');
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
