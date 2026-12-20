import { debugLog, errorLog } from '@core/utils/logger.js';
import * as mc from '@minecraft/server';

interface IntervalEntry {
  callback: () => void;
  tickInterval: number;
  nextRunTick: number;
}

const timeoutIds = new Set<number>();
const jobIds = new Set<number>();
const intervals = new Map<number, IntervalEntry>();
let nextIntervalId = 1;
let masterIntervalId: number | undefined;
let currentStepTicks = 0;
let tickCount = 0;

function gcd(a: number, b: number): number {
  while (b !== 0) {
    const t = b;
    b = a % b;
    a = t;
  }
  return a;
}

function computeOptimalStep(): number {
  let step = 0;
  for (const item of intervals.values()) {
    const t = Math.max(1, Math.floor(item.tickInterval));
    step = step === 0 ? t : gcd(step, t);
    if (step === 1) {
      return 1;
    }
  }
  return step || 1;
}

function syncMasterInterval(): void {
  if (intervals.size === 0) {
    if (masterIntervalId !== undefined) {
      mc.system.clearRun(masterIntervalId);
      masterIntervalId = undefined;
      currentStepTicks = 0;
    }
    return;
  }

  const optimalStep = computeOptimalStep();
  if (masterIntervalId !== undefined && currentStepTicks === optimalStep) {
    return;
  }

  if (masterIntervalId !== undefined) {
    mc.system.clearRun(masterIntervalId);
  }
  currentStepTicks = optimalStep;
  masterIntervalId = mc.system.runInterval(() => {
    tickCount += currentStepTicks;
    for (const interval of intervals.values()) {
      if (tickCount >= interval.nextRunTick) {
        interval.nextRunTick = tickCount + interval.tickInterval;
        try {
          interval.callback();
        } catch (err) {
          errorLog('[TimerManager] Unhandled error in interval callback:', err);
        }
      }
    }
  }, currentStepTicks);
}

/**
 * Schedules a recurring task executed at a fixed tick interval.
 *
 * @param callback Callback executed on every interval cycle.
 * @param tickInterval Interval length in engine ticks.
 * @returns Unique numeric handle identifying the tracked interval.
 */
export function setTrackedInterval(callback: () => void, tickInterval: number): number {
  const id = nextIntervalId++;
  const safeInterval = Number.isFinite(tickInterval) ? Math.max(1, Math.floor(tickInterval)) : 72_000;
  intervals.set(id, {
    callback,
    tickInterval: safeInterval,
    nextRunTick: tickCount + safeInterval,
  });
  syncMasterInterval();
  return id;
}

/**
 * Schedules a tracked one-shot timeout that is cleaned up on addon shutdown.
 *
 * @param callback Function to invoke after the delay.
 * @param tickDelay Delay in game ticks.
 * @returns Timeout identifier.
 */
export function setTrackedTimeout(callback: () => void, tickDelay: number): number {
  const safeDelay = Number.isFinite(tickDelay) ? Math.max(0, Math.floor(tickDelay)) : 0;
  let id: number | undefined;
  let ranSync = false;
  // eslint-disable-next-line prefer-const -- assigned after callback creation to guard against synchronous execution TDZ
  id = mc.system.runTimeout(() => {
    ranSync = true;
    if (id !== undefined) {
      timeoutIds.delete(id);
    }
    try {
      callback();
    } catch (error) {
      errorLog('[TimerManager] Error in tracked timeout callback:', error);
    }
  }, safeDelay);
  if (!ranSync) {
    timeoutIds.add(id);
  }
  return id;
}

/**
 * Schedules a generator job with `mc.system.runJob` and removes it from tracking once completed.
 *
 * @param generator Generator workload to execute across ticks.
 * @returns Numeric job identifier.
 */
export function setTrackedJob(generator: Generator<void, void, void>): number {
  // eslint-disable-next-line prefer-const -- assigned after generator creation to guard against synchronous execution TDZ
  let jobId: number | undefined;
  let finishedSync = false;
  function* trackedGenerator(): Generator<void, void, void> {
    try {
      yield* generator;
    } finally {
      finishedSync = true;
      if (jobId !== undefined) {
        jobIds.delete(jobId);
      }
    }
  }
  jobId = mc.system.runJob(trackedGenerator());
  if (!finishedSync) {
    jobIds.add(jobId);
  }
  return jobId;
}

export function clearTrackedInterval(id: number): void {
  if (intervals.delete(id)) {
    syncMasterInterval();
  }
}

export function clearTrackedTimeout(id: number): void {
  if (timeoutIds.has(id)) {
    mc.system.clearRun(id);
    timeoutIds.delete(id);
  }
}

export function clearTrackedJob(id: number): void {
  if (jobIds.has(id)) {
    if (typeof mc.system.clearJob === 'function') {
      mc.system.clearJob(id);
    }
    jobIds.delete(id);
  }
}

export function cleanupTimers(): void {
  debugLog(
    `[TimerManager] Clearing ${intervals.size} intervals, ${timeoutIds.size} timeouts, and ${jobIds.size} jobs.`,
  );

  intervals.clear();
  nextIntervalId = 1;
  tickCount = 0;
  currentStepTicks = 0;
  if (masterIntervalId !== undefined) {
    mc.system.clearRun(masterIntervalId);
    masterIntervalId = undefined;
  }

  for (const id of timeoutIds) {
    mc.system.clearRun(id);
  }
  timeoutIds.clear();

  if (typeof mc.system.clearJob === 'function') {
    for (const id of jobIds) {
      mc.system.clearJob(id);
    }
  }
  jobIds.clear();

  debugLog('[TimerManager] All tracked timers and jobs have been cleared.');
}

export function getTimerStats(): { intervals: number; timeouts: number; jobs: number } {
  return {
    intervals: intervals.size,
    timeouts: timeoutIds.size,
    jobs: jobIds.size,
  };
}
