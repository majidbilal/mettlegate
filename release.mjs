// mettlegate release: a deploy has a way back that was tried, is checked afterwards, and is judged by its slowest requests.
// Pure functions on settings and recorded results: gate.mjs runs the commands and decides whether a finding warns or refuses.

const DAY = 86400000;
const REHEARSAL_DAYS = 90;
const FEWEST_CHECKS = 2;
const FEWEST_TIMINGS = 20; // fewer than 20 cannot show the slowest 5%
const SHARE_WITHIN = 0.95;

export const ROLLBACK_HELP = 'set "rollback": {"cmd": "<goes back to the last good version>", "test": "<tries it on a test copy>"} in .claude/gate.json, then run gate rollback';
export const SPEED_HELP = 'set "speed": {"cmd": "<prints one \'<request> <ms>\' line per request>", "limitMs": 150} (speed.cmd, speed.limitMs) in .claude/gate.json, then run gate speed';

export function rollbackProblem(settings, tried, now) {
  if (!settings?.cmd) return `there is no way back to the last good version: ${ROLLBACK_HELP}`;
  if (!tried) return 'the way back has never been tried: gate rollback';
  if (!tried.ok) return `the way back did not work when it was tried on ${tried.at.slice(0, 10)}: fix it, then gate rollback`;
  const days = Math.floor((now - Date.parse(tried.at)) / DAY);
  return days > REHEARSAL_DAYS ? `the way back was last tried ${days} days ago: gate rollback` : null;
}

export function checksProblem(checks) {
  if (checks.length >= FEWEST_CHECKS) return null;
  return `${checks.length} production check(s) set: "watch" needs the health address and one key page, so gate watch can tell whether the deploy works`;
}

// "<request> <ms>" per line; other lines are ignored
export function readTimings(output) {
  const timings = new Map();
  for (const line of output.split(/\r?\n/)) {
    const [, request, ms] = /^\s*(\S.*?)\s+(\d+(?:\.\d+)?)\s*$/.exec(line) || [];
    if (request) timings.set(request, [...(timings.get(request) || []), Number(ms)]);
  }
  return timings;
}

// the time that 95% of the requests stay within
export function slowEnd(times) {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * SHARE_WITHIN) - 1];
}

export function judgeSpeed(timings, limitMs) {
  return [...timings].map(([request, times]) => {
    if (times.length < FEWEST_TIMINGS) return { ok: false, text: `${request}: ${times.length} timing(s), at least ${FEWEST_TIMINGS} are needed to judge the slowest 5%` };
    const ms = slowEnd(times), ok = ms <= limitMs;
    return { ok, text: `${request}: 95 of 100 requests finish within ${ms} ms${ok ? '' : `, over the limit ${limitMs} ms`}` };
  });
}

export function speedProblem(settings, measured, lastDeploy) {
  if (!settings?.cmd) return `the slowest requests have never been measured: ${SPEED_HELP}`;
  if (!measured) return 'the slowest requests have never been measured: gate speed';
  if (!measured.ok) return `the last speed check did not pass (${measured.fails.slice(0, 3).join('; ')}): fix it, then gate speed`;
  return lastDeploy && measured.at < lastDeploy.at ? 'the speed was measured before the last deploy, so it says nothing about what is live: gate speed' : null;
}
