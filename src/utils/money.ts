// API values are decimal units. Storage uses hundredths for both cash and stock.
export const amountLimit = 900_000_000_000_000;

export function cents(amount: string): number {
  const [whole, fraction = ''] = amount.split('.');
  return Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')));
}

export function decimal(amount: number | bigint | string): string {
  const units = BigInt(amount);
  return `${units / 100n}.${String(units % 100n).padStart(2, '0')}`;
}
