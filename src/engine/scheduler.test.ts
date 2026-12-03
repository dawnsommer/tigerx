import { describe, expect, it } from 'vitest';
import {
  addDays,
  diffDays,
  enumerateDates,
  formatFullDate,
  formatMonthYear,
  formatShortDate,
  getDayOfWeek,
  getMondayBasedDayOfWeek,
  groupDatesIntoWeeks,
} from './dates';
import {
  autoSpreadSchedule,
  computeScheduleStats,
  createInitialPlannerState,
  previewRebalance,
  rebalanceSchedule,
  renumberCMSDays,
} from './scheduler';
import { exportPlannerJSON, parseImportedPlannerJSON } from './storage';

describe('dates utilities', () => {
  it('enumerates dates across year boundaries without timezone drift', () => {
    const dates = enumerateDates('2026-12-03', '2027-01-28');
    expect(dates).toHaveLength(57);
    expect(dates[0]).toBe('2026-12-03');
    expect(dates[dates.length - 1]).toBe('2027-01-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(diffDays('2026-12-03', '2027-01-28')).toBe(56);
  });

  it('computes weekdays and formats dates deterministically', () => {
    // 2026-12-03 is a Thursday
    expect(getDayOfWeek('2026-12-03')).toBe(4);
    expect(getMondayBasedDayOfWeek('2026-12-03')).toBe(3);
    expect(formatShortDate('2026-12-03')).toBe('Dec 3');
    expect(formatFullDate('2026-12-03')).toBe('Thu, Dec 3, 2026');
    expect(formatMonthYear('2026-12-03')).toBe('December 2026');
    expect(formatMonthYear('2027-01-28')).toBe('January 2027');
  });

  it('groups dates into Mon-Sun 7-column weeks with null padding', () => {
    const dates = enumerateDates('2026-12-03', '2027-01-28');
    const weeks = groupDatesIntoWeeks(dates);
    expect(weeks.length).toBeGreaterThanOrEqual(8);
    // First week starts on Thu (index 3), so Mon/Tue/Wed are null
    expect(weeks[0].slice(0, 3)).toEqual([null, null, null]);
    expect(weeks[0][3]).toBe('2026-12-03');
    // Every week has 7 columns
    for (const row of weeks) {
      expect(row).toHaveLength(7);
    }
    // Last date 2027-01-28 is Thursday (index 3), so Fri/Sat/Sun are null
    const lastWeek = weeks[weeks.length - 1];
    expect(lastWeek[3]).toBe('2027-01-28');
    expect(lastWeek.slice(4)).toEqual([null, null, null]);
  });
});

describe('scheduler — default timeline', () => {
  it('generates the full Dec 3 2026 -> Jan 28 2027 timeline with exact stats', () => {
    const state = createInitialPlannerState();
    const stats = computeScheduleStats(state);

    expect(stats.totalCalendarDays).toBe(57);
    expect(stats.leaveDaysCount).toBe(6);
    expect(stats.studyDaysAvailable).toBe(50);
    expect(state.days['2027-01-28']?.dayTypeId).toBe('exam');
    expect(state.days['2027-01-28']?.pinned).toBe(true);
  });

  it('never schedules SAs, CMS, or AMBOSS on leave days (Dec 6-7 and Dec 25-28)', () => {
    const state = createInitialPlannerState();
    const leaveDates = [
      '2026-12-06',
      '2026-12-07',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
    ];

    for (const date of leaveDates) {
      const day = state.days[date];
      expect(day).toBeDefined();
      expect(day.dayTypeId).toBe('leave');
      expect(day.saId).toBeUndefined();
      expect(day.cmsRange).toBeUndefined();
    }
  });

  it('places all 9 default SAs (7 two-day consecutive + 2 one-day = 16 SA days)', () => {
    const state = createInitialPlannerState();
    const stats = computeScheduleStats(state);

    expect(stats.saTotalCount).toBe(9);
    expect(stats.saScheduledCount).toBe(9);
    expect(stats.saDaysRequired).toBe(16);
    expect(stats.saDaysScheduled).toBe(16);
    expect(stats.unplacedSAs).toHaveLength(0);

    const allDates = enumerateDates(state.config.startDate, state.config.examDate);

    // Check every SA's placement
    for (const sa of state.selfAssessments) {
      const saDays = allDates
        .map((d) => state.days[d])
        .filter((day) => day.saId === sa.id);

      expect(saDays).toHaveLength(sa.durationDays);
      if (sa.durationDays === 2) {
        expect(saDays[0].dayTypeId).toBe('sa-take');
        expect(saDays[0].saPart).toBe(1);
        expect(saDays[1].dayTypeId).toBe('sa-review');
        expect(saDays[1].saPart).toBe(2);
        // Must be consecutive calendar days
        expect(diffDays(saDays[0].date, saDays[1].date)).toBe(1);
      } else {
        expect(saDays[0].dayTypeId).toBe('sa-take');
        expect(saDays[0].saPart).toBe(1);
      }
    }

    // Final 1-day SA (Free 120) should be anchored ~2 days before exam
    const lastSA = state.selfAssessments[state.selfAssessments.length - 1];
    const lastSADay = allDates
      .map((d) => state.days[d])
      .find((day) => day.saId === lastSA.id);
    expect(lastSADay?.date).toBe('2027-01-26');
  });

  it('schedules all 30 CMS forms across 15 days sequentially (#1-2 .. #29-30) with 2 CMS : 1 AMBOSS rhythm', () => {
    const state = createInitialPlannerState();
    const stats = computeScheduleStats(state);

    expect(stats.cmsTargetForms).toBe(30);
    expect(stats.cmsScheduledForms).toBe(30);
    expect(stats.cmsDaysCount).toBe(15);
    expect(stats.cmsShortfall).toBe(0);

    const allDates = enumerateDates(state.config.startDate, state.config.examDate);
    const dtMap = new Map(state.dayTypes.map((dt) => [dt.id, dt]));

    const cmsDays = allDates
      .map((d) => state.days[d])
      .filter((day) => (dtMap.get(day.dayTypeId)?.cmsCount ?? 0) > 0);

    expect(cmsDays).toHaveLength(15);
    cmsDays.forEach((day, idx) => {
      expect(day.cmsRange).toEqual([idx * 2 + 1, idx * 2 + 2]);
    });

    // Verify study rhythm on non-leave, non-exam, non-SA slots while CMS are active
    const nonSASlots = allDates
      .map((d) => state.days[d])
      .filter((day) => {
        const role = dtMap.get(day.dayTypeId)?.role;
        return role !== 'leave' && role !== 'exam' && role !== 'sa';
      });

    // First 21 study slots should follow 7 full cycles of [CMS, CMS, AMBOSS]
    for (let cycle = 0; cycle < 7; cycle++) {
      const base = cycle * 3;
      expect(dtMap.get(nonSASlots[base].dayTypeId)?.role).toBe('cms');
      expect(dtMap.get(nonSASlots[base + 1].dayTypeId)?.role).toBe('cms');
      expect(dtMap.get(nonSASlots[base + 2].dayTypeId)?.role).toBe('amboss');
    }
    // 22nd slot is the 15th CMS day (forms 29-30)
    expect(dtMap.get(nonSASlots[21].dayTypeId)?.role).toBe('cms');
  });
});

describe('scheduler — dynamic CMS & SA scaling', () => {
  it('handles cmsTargetCount = 39 (+9) and odd final CMS day [39, 39]', () => {
    const base = createInitialPlannerState();
    const spread = autoSpreadSchedule({
      ...base,
      config: { ...base.config, cmsTargetCount: 39 },
    });
    const stats = computeScheduleStats(spread);

    expect(stats.cmsScheduledForms).toBe(39);
    expect(stats.cmsDaysCount).toBe(20);
    expect(stats.cmsShortfall).toBe(0);

    const allDates = enumerateDates(spread.config.startDate, spread.config.examDate);
    const cmsDays = allDates
      .map((d) => spread.days[d])
      .filter((day) => day.cmsRange !== undefined);
    const lastCmsDay = cmsDays[cmsDays.length - 1];
    expect(lastCmsDay.cmsRange).toEqual([39, 39]);
    expect(lastCmsDay.tasks.some((t) => /1 CMS Form/i.test(t.label))).toBe(true);
  });

  it('handles cmsTargetCount = 21 (-9)', () => {
    const base = createInitialPlannerState();
    const spread = autoSpreadSchedule({
      ...base,
      config: { ...base.config, cmsTargetCount: 21 },
    });
    const stats = computeScheduleStats(spread);

    expect(stats.cmsScheduledForms).toBe(21);
    expect(stats.cmsDaysCount).toBe(11);
    expect(stats.cmsShortfall).toBe(0);
  });

  it('handles odd cmsTargetCount = 29 cleanly', () => {
    const base = createInitialPlannerState();
    const spread = autoSpreadSchedule({
      ...base,
      config: { ...base.config, cmsTargetCount: 29 },
    });
    const stats = computeScheduleStats(spread);

    expect(stats.cmsScheduledForms).toBe(29);
    expect(stats.cmsDaysCount).toBe(15);
    expect(stats.cmsShortfall).toBe(0);

    const allDates = enumerateDates(spread.config.startDate, spread.config.examDate);
    const cmsDays = allDates
      .map((d) => spread.days[d])
      .filter((day) => day.cmsRange !== undefined);
    expect(cmsDays[cmsDays.length - 1].cmsRange).toEqual([29, 29]);
  });

  it('handles 10 SAs (+1) and 8 SAs (-1)', () => {
    const base = createInitialPlannerState();

    // +1 two-day SA -> 10 SAs, 18 SA days
    const with10 = autoSpreadSchedule({
      ...base,
      selfAssessments: [
        ...base.selfAssessments.slice(0, -1),
        {
          id: 'sa-extra-uwsa1',
          name: 'UWSA 1',
          category: 'UWSA',
          durationDays: 2,
          completed: false,
        },
        base.selfAssessments[base.selfAssessments.length - 1],
      ],
    });
    const stats10 = computeScheduleStats(with10);
    expect(stats10.saTotalCount).toBe(10);
    expect(stats10.saScheduledCount).toBe(10);
    expect(stats10.saDaysScheduled).toBe(18);
    expect(stats10.unplacedSAs).toHaveLength(0);

    // -1 two-day SA -> 8 SAs, 14 SA days
    const with8 = autoSpreadSchedule({
      ...base,
      selfAssessments: base.selfAssessments.slice(1),
    });
    const stats8 = computeScheduleStats(with8);
    expect(stats8.saTotalCount).toBe(8);
    expect(stats8.saScheduledCount).toBe(8);
    expect(stats8.saDaysScheduled).toBe(14);
    expect(stats8.unplacedSAs).toHaveLength(0);
  });

  it('supports backloaded SA placement mode', () => {
    const base = createInitialPlannerState();
    const evenState = autoSpreadSchedule({
      ...base,
      config: {
        ...base.config,
        rules: { ...base.config.rules, saPlacement: 'even' },
      },
    });
    const backloadedState = autoSpreadSchedule({
      ...base,
      config: {
        ...base.config,
        rules: { ...base.config.rules, saPlacement: 'backloaded' },
      },
    });

    const statsBack = computeScheduleStats(backloadedState);
    expect(statsBack.saScheduledCount).toBe(9);
    expect(statsBack.unplacedSAs).toHaveLength(0);

    const allDates = enumerateDates(base.config.startDate, base.config.examDate);
    const firstEvenSA = allDates.find((d) => evenState.days[d].saId !== undefined)!;
    const firstBackSA = allDates.find(
      (d) => backloadedState.days[d].saId !== undefined
    )!;
    expect(diffDays(firstEvenSA, firstBackSA)).toBeGreaterThanOrEqual(0);
  });
});

describe('scheduler — pinned days & renumbering', () => {
  it('preserves pinned days when ignorePins is false and overrides when ignorePins is true', () => {
    const initial = createInitialPlannerState();
    const targetDate = '2026-12-10';
    const customNote = 'Pinned review focus';

    const withPin = renumberCMSDays({
      ...initial,
      days: {
        ...initial.days,
        [targetDate]: {
          ...initial.days[targetDate],
          dayTypeId: 'review',
          pinned: true,
          saId: undefined,
          saPart: undefined,
          note: customNote,
        },
      },
    });

    const respected = autoSpreadSchedule(withPin, { ignorePins: false });
    expect(respected.days[targetDate].pinned).toBe(true);
    expect(respected.days[targetDate].dayTypeId).toBe('review');
    expect(respected.days[targetDate].note).toBe(customNote);
    // All 9 SAs still placed even around the pinned day
    expect(computeScheduleStats(respected).saScheduledCount).toBe(9);

    const overridden = autoSpreadSchedule(withPin, { ignorePins: true });
    expect(overridden.days[targetDate].pinned).toBe(false);
    // Note is still preserved gracefully even on re-spread
    expect(overridden.days[targetDate].note).toBe(customNote);
  });

  it('counts open overflow days accurately in reviewDaysCount', () => {
    const base = createInitialPlannerState();
    const withOpenOverflow = autoSpreadSchedule({
      ...base,
      config: {
        ...base.config,
        rules: { ...base.config.rules, overflowFill: 'open' },
      },
    });
    const stats = computeScheduleStats(withOpenOverflow);
    expect(stats.reviewDaysCount).toBe(12);
    expect(stats.cmsScheduledForms).toBe(30);
    expect(stats.saScheduledCount).toBe(9);
  });
});

describe('storage — export/import round-trip & validation', () => {
  it('round-trips a full PlannerState cleanly', () => {
    const state = createInitialPlannerState();
    const json = exportPlannerJSON(state);
    const result = parseImportedPlannerJSON(json);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state).toEqual(state);
    }
  });

  it('rejects malformed or invalid JSON payloads', () => {
    expect(parseImportedPlannerJSON('not valid json').ok).toBe(false);
    expect(parseImportedPlannerJSON('[]').ok).toBe(false);
    expect(parseImportedPlannerJSON('{}').ok).toBe(false);

    const valid = createInitialPlannerState();
    // Invalid date order (exam before start)
    const badDates = {
      ...valid,
      config: { ...valid.config, startDate: '2027-02-01', examDate: '2027-01-01' },
    };
    expect(parseImportedPlannerJSON(JSON.stringify(badDates)).ok).toBe(false);

    // Empty dayTypes
    const noDayTypes = { ...valid, dayTypes: [] };
    expect(parseImportedPlannerJSON(JSON.stringify(noDayTypes)).ok).toBe(false);

    // Bad day entry
    const badDay = {
      ...valid,
      days: { 'not-a-date': { dayTypeId: 'open', tasks: [] } },
    };
    expect(parseImportedPlannerJSON(JSON.stringify(badDay)).ok).toBe(false);
  });

  it('parses both legacy JSON (without skipped/cmsDone) and new rebalanced JSON cleanly', () => {
    const base = createInitialPlannerState();
    // Legacy JSON without any new optional fields
    const legacyJson = exportPlannerJSON(base);
    const legacyParsed = parseImportedPlannerJSON(legacyJson);
    expect(legacyParsed.ok).toBe(true);
    if (legacyParsed.ok) {
      expect(legacyParsed.state.config.cmsCompletedOffset).toBeUndefined();
      expect(legacyParsed.state.config.lastRebalanceDate).toBeUndefined();
      expect(legacyParsed.state.days['2026-12-03'].skipped).toBeUndefined();
      expect(legacyParsed.state.days['2026-12-03'].cmsDone).toBeUndefined();
    }

    // New JSON with skipped, cmsDone, cmsCompletedOffset, lastRebalanceDate
    const rebalanced = rebalanceSchedule(base, {
      fromDate: '2026-12-06',
      pastDayUpdates: {
        '2026-12-03': { status: 'done' },
        '2026-12-04': { status: 'partial', cmsDone: 1 },
        '2026-12-05': { status: 'skipped' },
      },
      completedSAIds: [],
      cmsDoneTotal: 5,
      keepPinnedFuture: true,
    });
    const newJson = exportPlannerJSON(rebalanced);
    const newParsed = parseImportedPlannerJSON(newJson);
    expect(newParsed.ok).toBe(true);
    if (newParsed.ok) {
      expect(newParsed.state).toEqual(rebalanced);
      expect(newParsed.state.config.lastRebalanceDate).toBe('2026-12-06');
      expect(newParsed.state.config.cmsCompletedOffset).toBe(2);
      expect(newParsed.state.days['2026-12-04'].cmsDone).toBe(1);
      expect(newParsed.state.days['2026-12-05'].skipped).toBe(true);
    }

    // Rejects invalid new fields
    const badOffset = {
      ...rebalanced,
      config: { ...rebalanced.config, cmsCompletedOffset: 'not-a-number' },
    };
    expect(parseImportedPlannerJSON(JSON.stringify(badOffset)).ok).toBe(false);

    const badRebalanceDate = {
      ...rebalanced,
      config: { ...rebalanced.config, lastRebalanceDate: 'bad-date' },
    };
    expect(parseImportedPlannerJSON(JSON.stringify(badRebalanceDate)).ok).toBe(false);

    const badCmsDone = {
      ...rebalanced,
      days: {
        ...rebalanced.days,
        '2026-12-04': { ...rebalanced.days['2026-12-04'], cmsDone: -2 },
      },
    };
    expect(parseImportedPlannerJSON(JSON.stringify(badCmsDone)).ok).toBe(false);
  });
});

describe('scheduler — Catch-Up & Rebalance engine', () => {
  it('redistributes all 30 CMS (#1-2..#29-30) and 9 SAs when slacking off Dec 3-5 and rebalancing from Dec 6', () => {
    const base = createInitialPlannerState();
    const rebalanced = rebalanceSchedule(base, {
      fromDate: '2026-12-06',
      pastDayUpdates: {
        '2026-12-03': { status: 'skipped' },
        '2026-12-04': { status: 'skipped' },
        '2026-12-05': { status: 'skipped' },
      },
      completedSAIds: [],
      cmsDoneTotal: 0,
      keepPinnedFuture: true,
    });

    // Dec 3-5 marked skipped, no CMS ranges
    for (const d of ['2026-12-03', '2026-12-04', '2026-12-05']) {
      expect(rebalanced.days[d].skipped).toBe(true);
      expect(rebalanced.days[d].completed).toBe(false);
      expect(rebalanced.days[d].cmsRange).toBeUndefined();
    }

    // Dec 6-7 leave days respected
    expect(rebalanced.days['2026-12-06'].dayTypeId).toBe('leave');
    expect(rebalanced.days['2026-12-07'].dayTypeId).toBe('leave');

    const stats = computeScheduleStats(rebalanced);
    expect(stats.skippedDaysCount).toBe(3);
    expect(stats.cmsScheduledForms).toBe(30);
    expect(stats.cmsCompletedForms).toBe(0);
    expect(stats.cmsShortfall).toBe(0);
    expect(stats.saScheduledCount).toBe(9);
    expect(stats.unplacedSAs).toHaveLength(0);

    // All 15 CMS days sit in Dec 8 .. Jan 27 numbered #1-2 .. #29-30
    const allDates = enumerateDates(rebalanced.config.startDate, rebalanced.config.examDate);
    const cmsDays = allDates
      .map((d) => rebalanced.days[d])
      .filter((day) => day.cmsRange !== undefined);

    expect(cmsDays).toHaveLength(15);
    expect(cmsDays[0].date >= '2026-12-08').toBe(true);
    expect(cmsDays[0].cmsRange).toEqual([1, 2]);
    expect(cmsDays[cmsDays.length - 1].cmsRange).toEqual([29, 30]);
  });

  it('handles partial progress (Dec 3 done 2 CMS, Dec 4 partial 1 CMS, Dec 5 skipped) -> future starts at CMS #4-5', () => {
    const base = createInitialPlannerState();
    const rebalanced = rebalanceSchedule(base, {
      fromDate: '2026-12-06',
      pastDayUpdates: {
        '2026-12-03': { status: 'done' },
        '2026-12-04': { status: 'partial', cmsDone: 1 },
        '2026-12-05': { status: 'skipped' },
      },
      completedSAIds: [],
      cmsDoneTotal: 3,
      keepPinnedFuture: true,
    });

    expect(rebalanced.days['2026-12-03'].completed).toBe(true);
    expect(rebalanced.days['2026-12-03'].cmsRange).toEqual([1, 2]);
    expect(rebalanced.days['2026-12-04'].completed).toBe(true);
    expect(rebalanced.days['2026-12-04'].cmsDone).toBe(1);
    expect(rebalanced.days['2026-12-04'].cmsRange).toEqual([3, 3]);
    expect(rebalanced.days['2026-12-05'].skipped).toBe(true);
    expect(rebalanced.days['2026-12-05'].cmsRange).toBeUndefined();
    expect(rebalanced.config.cmsCompletedOffset).toBeUndefined();

    const futureDates = enumerateDates('2026-12-06', '2027-01-27');
    const futureCmsDays = futureDates
      .map((d) => rebalanced.days[d])
      .filter((day) => day.cmsRange !== undefined);

    expect(futureCmsDays[0].cmsRange).toEqual([4, 5]);
    expect(futureCmsDays[futureCmsDays.length - 1].cmsRange).toEqual([30, 30]);

    const stats = computeScheduleStats(rebalanced);
    expect(stats.cmsCompletedForms).toBe(3);
    expect(stats.cmsScheduledForms).toBe(30);
    expect(stats.cmsShortfall).toBe(0);
    expect(stats.skippedDaysCount).toBe(1);
    expect(stats.saScheduledCount).toBe(9);
  });

  it('supports direct cmsDoneTotal override without touching day pills on both Dec 3 and Dec 6', () => {
    const base = createInitialPlannerState();

    // Override on Dec 3 (startDate)
    const onDec3 = rebalanceSchedule(base, {
      fromDate: '2026-12-03',
      pastDayUpdates: {},
      completedSAIds: [],
      cmsDoneTotal: 6,
      keepPinnedFuture: true,
    });
    expect(onDec3.config.cmsCompletedOffset).toBe(6);
    const dec3CmsDays = enumerateDates('2026-12-03', '2027-01-27')
      .map((d) => onDec3.days[d])
      .filter((day) => day.cmsRange !== undefined);
    expect(dec3CmsDays[0].cmsRange).toEqual([7, 8]);
    expect(dec3CmsDays[dec3CmsDays.length - 1].cmsRange).toEqual([29, 30]);
    const statsDec3 = computeScheduleStats(onDec3);
    expect(statsDec3.cmsCompletedForms).toBe(6);
    expect(statsDec3.cmsScheduledForms).toBe(30);
    expect(statsDec3.cmsShortfall).toBe(0);

    // Override on Dec 6 without touching Dec 3-5 day pills
    const onDec6 = rebalanceSchedule(base, {
      fromDate: '2026-12-06',
      pastDayUpdates: {},
      completedSAIds: [],
      cmsDoneTotal: 6,
      keepPinnedFuture: true,
    });
    expect(onDec6.config.cmsCompletedOffset).toBe(6);
    const dec6FutureCmsDays = enumerateDates('2026-12-06', '2027-01-27')
      .map((d) => onDec6.days[d])
      .filter((day) => day.cmsRange !== undefined);
    expect(dec6FutureCmsDays[0].cmsRange).toEqual([7, 8]);
    expect(dec6FutureCmsDays[dec6FutureCmsDays.length - 1].cmsRange).toEqual([29, 30]);
    const statsDec6 = computeScheduleStats(onDec6);
    expect(statsDec6.cmsCompletedForms).toBe(6);
    expect(statsDec6.cmsScheduledForms).toBe(30);
    expect(statsDec6.cmsShortfall).toBe(0);
  });

  it('keeps completed SA in past history and moves uncompleted past SA to future without duplication', () => {
    const base = createInitialPlannerState();
    const allDates = enumerateDates(base.config.startDate, base.config.examDate);

    // Find the first 2-day SA (NBME 10) and its dates
    const firstSA = base.selfAssessments[0];
    const firstSADates = allDates.filter((d) => base.days[d].saId === firstSA.id);
    expect(firstSADates).toHaveLength(2);
    const afterFirstSA = addDays(firstSADates[1], 1);

    // Case A: SA is completed -> stays in past history, NOT duplicated in future
    const completedRun = rebalanceSchedule(base, {
      fromDate: afterFirstSA,
      pastDayUpdates: {
        [firstSADates[0]]: { status: 'done' },
        [firstSADates[1]]: { status: 'done' },
      },
      completedSAIds: [firstSA.id],
      cmsDoneTotal: 4,
      keepPinnedFuture: true,
    });
    expect(completedRun.selfAssessments.find((s) => s.id === firstSA.id)?.completed).toBe(true);
    const completedOccurrences = allDates.filter(
      (d) => completedRun.days[d].saId === firstSA.id
    );
    expect(completedOccurrences).toEqual(firstSADates);
    expect(computeScheduleStats(completedRun).saScheduledCount).toBe(9);

    // Case B: SA is NOT completed -> cleared from past and moved to future without duplication
    const uncompletedRun = rebalanceSchedule(base, {
      fromDate: afterFirstSA,
      pastDayUpdates: {},
      completedSAIds: [],
      cmsDoneTotal: 4,
      keepPinnedFuture: true,
    });
    expect(uncompletedRun.selfAssessments.find((s) => s.id === firstSA.id)?.completed).toBe(false);
    expect(uncompletedRun.days[firstSADates[0]].saId).toBeUndefined();
    expect(uncompletedRun.days[firstSADates[1]].saId).toBeUndefined();
    const movedOccurrences = allDates.filter(
      (d) => uncompletedRun.days[d].saId === firstSA.id
    );
    expect(movedOccurrences).toHaveLength(2);
    expect(movedOccurrences[0] >= afterFirstSA).toBe(true);
    expect(computeScheduleStats(uncompletedRun).saScheduledCount).toBe(9);
  });

  it('handles mid-2-day-SA carry-over (Day 1 done on Dec 9, rebalance from Dec 10 -> Day 2 placed on Dec 10)', () => {
    const base = createInitialPlannerState();
    const nbme10 = base.selfAssessments[0];
    expect(nbme10.durationDays).toBe(2);

    // Put NBME 10 Day 1 on Dec 9 and Day 2 on Dec 10 in base state
    const allDates = enumerateDates(base.config.startDate, base.config.examDate);
    const cleanedDays = { ...base.days };
    for (const d of allDates) {
      if (cleanedDays[d].saId === nbme10.id) {
        cleanedDays[d] = {
          ...cleanedDays[d],
          dayTypeId: 'open',
          saId: undefined,
          saPart: undefined,
        };
      }
    }
    cleanedDays['2026-12-09'] = {
      ...cleanedDays['2026-12-09'],
      dayTypeId: 'sa-take',
      saId: nbme10.id,
      saPart: 1,
      completed: false,
    };
    cleanedDays['2026-12-10'] = {
      ...cleanedDays['2026-12-10'],
      dayTypeId: 'sa-review',
      saId: nbme10.id,
      saPart: 2,
      completed: false,
    };

    const seeded = { ...base, days: cleanedDays };
    const rebalanced = rebalanceSchedule(seeded, {
      fromDate: '2026-12-10',
      pastDayUpdates: {
        '2026-12-09': { status: 'done' },
      },
      completedSAIds: [], // NBME 10 not fully completed yet (Day 2 remains)
      cmsDoneTotal: 4,
      keepPinnedFuture: false,
    });

    // Day 1 stays on Dec 9
    expect(rebalanced.days['2026-12-09'].saId).toBe(nbme10.id);
    expect(rebalanced.days['2026-12-09'].saPart).toBe(1);
    expect(rebalanced.days['2026-12-09'].completed).toBe(true);

    // Day 2 Review placed right on Dec 10 (earliest open future slot)
    expect(rebalanced.days['2026-12-10'].dayTypeId).toBe('sa-review');
    expect(rebalanced.days['2026-12-10'].saId).toBe(nbme10.id);
    expect(rebalanced.days['2026-12-10'].saPart).toBe(2);

    // NBME 10 appears exactly twice (Dec 9 + Dec 10), and all 9 SAs are scheduled
    const nbme10Dates = allDates.filter((d) => rebalanced.days[d].saId === nbme10.id);
    expect(nbme10Dates).toEqual(['2026-12-09', '2026-12-10']);
    expect(computeScheduleStats(rebalanced).saScheduledCount).toBe(9);
  });

  it('previewRebalance matches rebalanceSchedule output accurately, including tight shortfall calculation', () => {
    const base = createInitialPlannerState();

    // Comfortable rebalance from Dec 6
    const comfortableInput = {
      fromDate: '2026-12-06',
      pastDayUpdates: {
        '2026-12-03': { status: 'skipped' as const },
        '2026-12-04': { status: 'skipped' as const },
        '2026-12-05': { status: 'skipped' as const },
      },
      completedSAIds: [],
      cmsDoneTotal: 0,
      keepPinnedFuture: true,
    };
    const previewOk = previewRebalance(base, comfortableInput);
    const actualOk = rebalanceSchedule(base, comfortableInput);
    const statsOk = computeScheduleStats(actualOk);

    expect(previewOk.fromDate).toBe('2026-12-06');
    expect(previewOk.cmsRemaining).toBe(30);
    expect(previewOk.cmsDaysNeeded).toBe(15);
    expect(previewOk.saRemainingCount).toBe(9);
    expect(previewOk.saDaysNeeded).toBe(16);
    expect(previewOk.unplacedSAsCount).toBe(0);
    expect(previewOk.cmsShortfall).toBe(0);
    expect(previewOk.shortfallDays).toBe(0);
    expect(previewOk.remainingStudyDays).toBe(47); // 50 - 3 skipped
    expect(previewOk.unplacedSAsCount).toBe(statsOk.unplacedSAs.length);
    expect(previewOk.cmsShortfall).toBe(statsOk.cmsShortfall);

    // Heavy slacking off -> rebalance from Jan 10 with 0 CMS and 0 SAs done (only 18 study days left for 16 SA days + 15 CMS days!)
    const tightInput = {
      fromDate: '2027-01-10',
      pastDayUpdates: {},
      completedSAIds: [],
      cmsDoneTotal: 0,
      keepPinnedFuture: false,
    };
    const previewTight = previewRebalance(base, tightInput);
    const actualTight = rebalanceSchedule(base, tightInput);
    const statsTight = computeScheduleStats(actualTight);

    expect(previewTight.remainingStudyDays).toBe(18);
    expect(previewTight.saDaysNeeded).toBe(16);
    expect(previewTight.cmsDaysNeeded).toBe(15);
    expect(previewTight.cmsShortfall).toBe(statsTight.cmsShortfall);
    expect(previewTight.cmsShortfall).toBeGreaterThan(0);
    expect(previewTight.unplacedSAsCount).toBe(statsTight.unplacedSAs.length);
    expect(previewTight.shortfallDays).toBeGreaterThan(0);
  });
});
