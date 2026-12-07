import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatTimeDelta, outputDrift, OutputFormat } from './output';

// Mock the engine so the CLI tests run on a clean checkout,
// before `pnpm -r build` produces packages/engine/dist.
vi.mock('@repostem/engine', () => ({
    classify: vi.fn((value: number) => {
        if (value < 0.3) return 'low';
        if (value < 0.6) return 'medium';
        return 'high';
    }),
    MetricClassification: { LOW: 'low', MEDIUM: 'medium', HIGH: 'high' },
    getMetricLabel: vi.fn((key: string) => key),
}));

const BASE_DATE = new Date('2026-12-07T12:00:00.000Z');
const MS_PER_SECOND = 1_000;
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

const before = (ms: number): Date => new Date(BASE_DATE.getTime() - ms);

const stripAnsi = (value: string): string =>
    value.replace(/\u001B\[[0-9;]*m/g, '');

describe('Output - formatTimeDelta', () => {
    describe('Under 60 seconds', () => {
        it('should return 0 seconds for identical snapshot dates', () => {
            expect(formatTimeDelta(BASE_DATE, BASE_DATE)).toBe('0 seconds');
        });

        it('should use the singular unit for exactly 1 second', () => {
            expect(formatTimeDelta(before(1 * MS_PER_SECOND), BASE_DATE)).toBe('1 second');
        });

        it('should return 15 seconds', () => {
            expect(formatTimeDelta(before(15 * MS_PER_SECOND), BASE_DATE)).toBe('15 seconds');
        });

        it('should return 42 seconds', () => {
            expect(formatTimeDelta(before(42 * MS_PER_SECOND), BASE_DATE)).toBe('42 seconds');
        });

        it('should return 59 seconds', () => {
            expect(formatTimeDelta(before(59 * MS_PER_SECOND), BASE_DATE)).toBe('59 seconds');
        });
    });

    describe('Under 60 minutes', () => {
        it('should return 1 minute at the 60 seconds boundary', () => {
            expect(formatTimeDelta(before(60 * MS_PER_SECOND), BASE_DATE)).toBe('1 minute');
        });

        it('should return 18 minutes', () => {
            expect(formatTimeDelta(before(18 * MS_PER_MINUTE), BASE_DATE)).toBe('18 minutes');
        });

        it('should return 59 minutes', () => {
            expect(formatTimeDelta(before(59 * MS_PER_MINUTE), BASE_DATE)).toBe('59 minutes');
        });
    });

    describe('Under 24 hours', () => {
        it('should return 2 hours for an exact 2 hour gap', () => {
            expect(formatTimeDelta(before(2 * MS_PER_HOUR), BASE_DATE)).toBe('2 hours');
        });

        it('should return 1 hour 1 minute', () => {
            expect(formatTimeDelta(before(MS_PER_HOUR + MS_PER_MINUTE), BASE_DATE)).toBe('1 hour 1 minute');
        });

        it('should return 6 hours 12 minutes', () => {
            expect(formatTimeDelta(before(6 * MS_PER_HOUR + 12 * MS_PER_MINUTE), BASE_DATE)).toBe('6 hours 12 minutes');
        });

        it('should return 23 hours 59 minutes', () => {
            expect(formatTimeDelta(before(23 * MS_PER_HOUR + 59 * MS_PER_MINUTE), BASE_DATE)).toBe('23 hours 59 minutes');
        });
    });

    describe('Between 1 and 30 days', () => {
        it('should return 1 day for an exact day gap', () => {
            expect(formatTimeDelta(before(MS_PER_DAY), BASE_DATE)).toBe('1 day');
        });

        it('should return 3 days 4 hours', () => {
            expect(formatTimeDelta(before(3 * MS_PER_DAY + 4 * MS_PER_HOUR), BASE_DATE)).toBe('3 days 4 hours');
        });

        it('should return 29 days 23 hours', () => {
            expect(formatTimeDelta(before(29 * MS_PER_DAY + 23 * MS_PER_HOUR), BASE_DATE)).toBe('29 days 23 hours');
        });
    });

    describe('30 days and beyond', () => {
        it('should return 1 month for exactly 30 days', () => {
            expect(formatTimeDelta(before(30 * MS_PER_DAY), BASE_DATE)).toBe('1 month');
        });

        it('should return 2 months 5 days for a 65 day gap', () => {
            expect(formatTimeDelta(before(65 * MS_PER_DAY), BASE_DATE)).toBe('2 months 5 days');
        });

        it('should return 6 months 12 days for a 192 day gap', () => {
            expect(formatTimeDelta(before(192 * MS_PER_DAY), BASE_DATE)).toBe('6 months 12 days');
        });

        it('should return 13 months 10 days for a 400 day gap without wrapping at 12 months', () => {
            expect(formatTimeDelta(before(400 * MS_PER_DAY), BASE_DATE)).toBe('13 months 10 days');
        });
    });

    describe('Input handling', () => {
        it('should accept Date objects', () => {
            expect(formatTimeDelta(before(42 * MS_PER_SECOND), BASE_DATE)).toBe('42 seconds');
        });

        it('should accept epoch millisecond numbers', () => {
            expect(formatTimeDelta(BASE_DATE.getTime() - 15 * MS_PER_SECOND, BASE_DATE.getTime())).toBe('15 seconds');
        });

        it('should accept ISO string dates', () => {
            expect(formatTimeDelta('2026-12-07T11:00:00.000Z', '2026-12-07T12:00:00.000Z')).toBe('1 hour');
        });

        it('should return a positive delta when snapshot dates are reversed', () => {
            const earlier = before(3 * MS_PER_DAY + 4 * MS_PER_HOUR);
            expect(formatTimeDelta(BASE_DATE, earlier)).toBe('3 days 4 hours');
        });

        it('should return unknown when the previous date is missing', () => {
            expect(formatTimeDelta(undefined, BASE_DATE)).toBe('unknown');
        });

        it('should return unknown when the current date is missing', () => {
            expect(formatTimeDelta(BASE_DATE, undefined)).toBe('unknown');
        });

        it('should return unknown when a date is nullish', () => {
            expect(formatTimeDelta(null as unknown as undefined, BASE_DATE)).toBe('unknown');
        });

        it('should return unknown when the previous date is invalid', () => {
            expect(formatTimeDelta('not-a-date', BASE_DATE)).toBe('unknown');
        });

        it('should return unknown when the current date is invalid', () => {
            expect(formatTimeDelta(BASE_DATE, 'not-a-date')).toBe('unknown');
        });
    });
});

describe('Output - outputDrift', () => {
    let logSpy: ReturnType<typeof vi.spyOn>;

    const buildDriftResult = (): any => ({
        previousSnapshot: {
            commitHash: 'abc123def4567890',
            dirty: false,
            date: before(3 * MS_PER_DAY + 4 * MS_PER_HOUR),
        },
        currentSnapshot: {
            commitHash: '789abcdef1234560',
            dirty: true,
            date: BASE_DATE,
        },
        riskChanges: {
            increasedCount: 1,
            decreasedCount: 0,
            items: [{ file: 'src/a.ts', previousRisk: 0.2, currentRisk: 0.5, delta: 0.3 }],
        },
        impactChanges: { increasedCount: 0, decreasedCount: 0, items: [] },
        dependencyChanges: { newEdges: 0, removedEdges: 0 },
        cycleChanges: { newCycles: [], resolvedCycles: [] },
        complexityScoreChange: { previousComplexityScore: 1.0, currentComplexityScore: 1.2, delta: 0.2 },
        hotspotChanges: { newHotspots: [], resolvedHotspots: [] },
    });

    beforeEach(() => {
        logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    });

    afterEach(() => {
        logSpy.mockRestore();
    });

    it('should print the time delta between Current Snapshot and Risk Changes in text output', () => {
        const result = buildDriftResult();

        outputDrift(result, OutputFormat.TEXT);

        const output = stripAnsi(logSpy.mock.calls.map(call => call.join(' ')).join('\n'));
        const timeDeltaIndex = output.indexOf('Time Delta:');
        expect(timeDeltaIndex).toBeGreaterThanOrEqual(0);
        expect(output).toContain('Time Delta: 3 days 4 hours');
        expect(output.indexOf('Current Snapshot:')).toBeLessThan(timeDeltaIndex);
        expect(timeDeltaIndex).toBeLessThan(output.indexOf('Risk Changes:'));
    });

    it('should print unknown as the time delta when snapshot dates are missing', () => {
        const result = buildDriftResult();
        delete result.previousSnapshot.date;
        delete result.currentSnapshot.date;

        outputDrift(result, OutputFormat.TEXT);

        const output = stripAnsi(logSpy.mock.calls.map(call => call.join(' ')).join('\n'));
        expect(output).toContain('Time Delta: unknown');
    });

    it('should emit the unmodified DriftResult JSON for JSON output', () => {
        const result = buildDriftResult();

        outputDrift(result, OutputFormat.JSON);

        const output = logSpy.mock.calls.map(call => call.join(' ')).join('\n');
        expect(JSON.parse(output)).toEqual(JSON.parse(JSON.stringify(result)));
    });
});
