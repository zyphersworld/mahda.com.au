// Australian Business Number check digit test (the ATO's published method).
// It catches typos; it does not prove the ABN is active. The ABN Lookup does that.
const WEIGHTS = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];

export function normaliseAbn(input) {
  return String(input ?? '').replace(/\s+/g, '');
}

export function isValidAbn(input) {
  const abn = normaliseAbn(input);
  if (!/^\d{11}$/.test(abn)) return false;
  const digits = abn.split('').map(Number);
  digits[0] -= 1;
  const sum = digits.reduce((t, d, i) => t + d * WEIGHTS[i], 0);
  return sum % 89 === 0;
}

export function formatAbn(input) {
  const a = normaliseAbn(input);
  return `${a.slice(0, 2)} ${a.slice(2, 5)} ${a.slice(5, 8)} ${a.slice(8, 11)}`;
}
