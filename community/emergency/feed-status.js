// Missing, invalid, stale or future-dated source times are not fresh data.
export function sourceTimeProblem(value, now = Date.now(), maxAge = 15 * 60000) {
  if (!value) return 'Feed update time is unavailable.';
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(time) || time > now + 5 * 60000) return 'Feed update time is invalid.';
  if (now - time > maxAge) return 'The source feed may be out of date.';
  return '';
}

export function warningProblem({ failed, checkedAt, sourceTime, partial = false, maxCheckAge = Infinity }, now = Date.now()) {
  if (failed) return 'Last warning refresh failed.';
  if (!checkedAt) return 'Current warning updates are unavailable.';
  if (now - checkedAt > maxCheckAge) return 'The last successful check is out of date.';
  const problem = sourceTimeProblem(sourceTime, now);
  if (problem) return problem;
  if (partial) return 'One or more neighbouring feeds could not be checked.';
  return '';
}

export function emptyWarningCopy(problem, scope) {
  return problem ? `Warning updates unavailable or incomplete near ${scope}. Check official sources.`
    : `No warnings or active incidents reported near ${scope} in the checked feeds. That is not an all-clear.`;
}
