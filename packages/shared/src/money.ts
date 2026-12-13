export function assertIntegerCents(value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new Error("Money must be a safe integer number of cents.");
  }
}

export function formatUsd(cents: number): string {
  assertIntegerCents(cents);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}

export function sumCents(values: readonly number[]): number {
  return values.reduce((total, value) => {
    assertIntegerCents(value);
    return total + value;
  }, 0);
}
