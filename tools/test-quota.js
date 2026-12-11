#!/usr/bin/env -S gjs -m
// Offline checks for the pure quota helpers, using the captured (key-free)
// fixture in tools/fixtures/. No network access is needed.
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import system from 'system';

import {
    estimateCredits,
    normalizeActivity,
    normalizeQuota,
    peakStatus,
    selectPanelWindow,
    shortWindowTag,
} from '../src/lib/quota.js';

let failures = 0;
function check(name, condition) {
    if (condition) {
        print(`ok - ${name}`);
    } else {
        failures += 1;
        printerr(`FAIL - ${name}`);
    }
}
function checkEq(name, actual, expected) {
    check(`${name} (got ${JSON.stringify(actual)})`,
        JSON.stringify(actual) === JSON.stringify(expected));
}

const scriptDir = GLib.path_get_dirname(GLib.filename_from_uri(import.meta.url)[0]);
const fixturePath = GLib.build_filenamev([scriptDir, 'fixtures', 'quota-sample.json']);
const [loaded, bytes] = Gio.File.new_for_path(fixturePath).load_contents(null);
if (!loaded) {
    printerr(`Cannot read ${fixturePath}`);
    system.exit(1);
}
const sample = JSON.parse(new TextDecoder().decode(bytes));

const {level, windows} = normalizeQuota(sample);
checkEq('plan level', level, 'pro');
checkEq('window count', windows.length, 3);
checkEq('windows ordered shortest first', windows.map(w => w.kind), ['5h', 'week', 'mcp']);

const [fiveHour, week, mcp] = windows;
checkEq('5-hour window length', fiveHour.windowSeconds, 5 * 3600);
checkEq('5-hour percentage', fiveHour.percentage, 1);
checkEq('weekly window length', week.windowSeconds, 7 * 86400);
checkEq('weekly percentage', week.percentage, 28);
checkEq('weekly window has no absolute values', [week.used, week.limit], [null, null]);
checkEq('mcp window used', mcp.used, 51);
checkEq('mcp window limit', mcp.limit, 1000);
checkEq('mcp window reset time', mcp.resetsAt, new Date(1798490849997).toISOString());
checkEq('mcp usageDetails count', mcp.usageDetails.length, 3);
checkEq('panel tag for weekly', shortWindowTag('week'), 'Wk');
checkEq('panel tag for 5-hour', shortWindowTag('5h'), '5h');

checkEq('credit estimate for pro weekly', estimateCredits(week, 'pro'),
    {used: 16800, limit: 60000, exact: false});
checkEq('exact credits for mcp window', estimateCredits(mcp, 'pro'),
    {used: 51, limit: 1000, exact: true});
checkEq('no estimate without a known plan', estimateCredits(week, null), null);
checkEq('no estimate for unknown window kind', estimateCredits(fiveHour, 'unknown-tier'), null);

checkEq('weekly mode picks the weekly window', selectPanelWindow(windows, 'week').kind, 'week');
checkEq('5h mode picks the 5-hour window', selectPanelWindow(windows, '5h').kind, '5h');
checkEq('tightest mode picks the burning window', selectPanelWindow(windows, 'tightest').kind, 'week');
checkEq('missing kind falls back to shortest window', selectPanelWindow(windows, 'month')?.kind, '5h');
checkEq('selection with no data', selectPanelWindow([], 'week'), null);
checkEq('mcp-only data still selects something', selectPanelWindow([mcp], 'week').kind, 'mcp');

// Peak pricing: Monday-Friday 14:00-18:00 UTC+8. 2026-12-11 is a Friday,
// 2026-12-12 a Saturday.
checkEq('peak mid-window (17:00 SGT)', peakStatus(Date.UTC(2026, 11, 11, 9, 0)).isPeak, true);
checkEq('peak ends at 18:00 SGT', peakStatus(Date.UTC(2026, 11, 11, 10, 0)).isPeak, false);
checkEq('weekend is never peak', peakStatus(Date.UTC(2026, 11, 12, 9, 0)).isPeak, false);
checkEq('minutes to peak start (13:30 SGT)',
    peakStatus(Date.UTC(2026, 11, 11, 5, 30)).minutesToChange, 30);
checkEq('minutes to peak end (17:30 SGT)',
    peakStatus(Date.UTC(2026, 11, 11, 9, 30)).minutesToChange, 30);
checkEq('minutes to Monday peak from Saturday evening',
    peakStatus(Date.UTC(2026, 11, 12, 12, 0)).minutesToChange > 0, true);

// A Lite-style payload: CREDIT_LIMIT entries carrying absolute credit values.
const litePayload = {data: {level: 'lite', limits: [
    {type: 'CREDIT_LIMIT', unit: 3, number: 5, percentage: 82, usage: 2000,
     currentValue: 1653, remaining: 346, nextResetTime: 1787176502893},
    {type: 'CREDIT_LIMIT', unit: 6, number: 1, percentage: 45, usage: 10000,
     currentValue: 4562, remaining: 5437, nextResetTime: 1787607163997},
]}};
const lite = normalizeQuota(litePayload);
checkEq('lite plan level', lite.level, 'lite');
checkEq('lite windows classified', lite.windows.map(w => w.kind), ['5h', 'week']);
checkEq('lite absolute credits kept', [lite.windows[0].used, lite.windows[0].limit], [1653, 2000]);
checkEq('lite remaining kept', lite.windows[0].remaining, 346);
checkEq('lite credits are exact', estimateCredits(lite.windows[0], 'lite').exact, true);

// An unknown unit code still produces a usable window, minus projection.
const unknown = normalizeQuota({data: {limits: [
    {type: 'TOKENS_LIMIT', unit: 9, number: 3, percentage: 10, nextResetTime: 1797108449998},
]}});
checkEq('unknown unit kind', unknown.windows[0].kind, 'custom');
checkEq('unknown unit has no projection', unknown.windows[0].windowSeconds, null);
checkEq('unknown unit label', unknown.windows[0].label, 'unit 9');

// Out-of-range percentages are clamped.
const clamped = normalizeQuota({data: {limits: [
    {type: 'TOKENS_LIMIT', unit: 6, number: 1, percentage: 130},
]}});
checkEq('percentage clamped to 100', clamped.windows[0].percentage, 100);

// Payloads with no limits at all.
checkEq('empty payload yields no windows', normalizeQuota({}).windows, []);
checkEq('auth-error payload yields no windows', normalizeQuota({success: false}).windows, []);

// Activity normalization from a model-usage payload.
// The local-time constructor keeps the "today" bucket independent of timezone.
const activity = normalizeActivity({
    x_time: ['2026-12-10', '2026-12-11'],
    modelCallCount: [10, 5],
    tokensUsage: [1000, 500],
    totalUsage: {
        totalModelCallCount: 15,
        totalTokensUsage: 1500,
        modelSummaryList: [
            {modelName: 'GLM-5.3', totalTokens: 1200},
            {modelName: 'GLM-5.4', totalTokens: 300},
            {modelName: 'GLM-4.5', totalTokens: 0},
        ],
    },
}, new Date(2026, 11, 11, 12, 0).getTime());
checkEq('activity totals', [activity.prompts, activity.tokens], [15, 1500]);
checkEq('activity models sorted, zeros dropped', activity.models.map(m => m.name), ['GLM-5.3', 'GLM-5.4']);
checkEq('activity model share', Math.round(activity.models[0].share * 100), 80);
checkEq('today summed from bucket labels', activity.today, {calls: 5, tokens: 500});
checkEq('average tokens per call', activity.avgTokensPerCall, 100);
checkEq('empty activity payload', normalizeActivity(null), null);
checkEq('payload without totals', normalizeActivity({x_time: []}), null);

if (failures) {
    printerr(`${failures} check(s) failed`);
    system.exit(1);
}
print('all checks passed');
