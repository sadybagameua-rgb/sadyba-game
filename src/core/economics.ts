export function breakEvenPriceUahPerTon(costsUah: number, tons: number): number | null {
  return tons > 0 ? costsUah / tons : null;
}
