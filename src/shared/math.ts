/** Exact fractions stay internal; persist numerator/denominator as decimal strings. */
export interface Rational {
  num: bigint;
  den: bigint;
}
export function rational(num: bigint, den = 1n): Rational {
  if (den === 0n) throw new Error("A rational denominator cannot be zero");
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  let a = num < 0n ? -num : num,
    b = den;
  while (b) {
    const rest = a % b;
    a = b;
    b = rest;
  }
  return { num: num / a, den: den / a };
}
export function addRational(a: Rational, b: Rational): Rational {
  return rational(a.num * b.den + b.num * a.den, a.den * b.den);
}
export function compareRational(a: Rational, b: Rational): number {
  const delta = a.num * b.den - b.num * a.den;
  return delta > 0n ? 1 : delta < 0n ? -1 : 0;
}
/** The caller supplies keys in the documented tie-break order. Uses integer products. */
export function largestRemainder(total: number, weights: number[]): number[] {
  if (
    !Number.isSafeInteger(total) ||
    total < 0 ||
    weights.some((n) => !Number.isSafeInteger(n) || n < 0)
  )
    throw new Error("Allocation requires nonnegative safe integers");
  const denominator = weights.reduce((sum, n) => sum + BigInt(n), 0n);
  if (denominator === 0n) {
    if (total === 0) return weights.map(() => 0);
    throw new Error("Cannot allocate positive money to zero weights");
  }
  const products = weights.map((n) => BigInt(total) * BigInt(n));
  const amounts = products.map((n) => Number(n / denominator));
  const order = products
    .map((n, i) => ({ i, remainder: n % denominator }))
    .sort((a, b) =>
      a.remainder === b.remainder
        ? a.i - b.i
        : a.remainder > b.remainder
          ? -1
          : 1,
    );
  const left = total - amounts.reduce((sum, n) => sum + n, 0);
  for (let i = 0; i < left; i++) amounts[order[i].i]++;
  return amounts;
}
