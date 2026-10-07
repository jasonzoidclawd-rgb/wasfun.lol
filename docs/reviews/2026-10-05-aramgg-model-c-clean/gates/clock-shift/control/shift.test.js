// The clock-shift control: inside a vitest worker, the clock reads CLOCK_SHIFT_DAYS days ahead of the real one.
test("the worker sees the shifted clock", () => {
  const days = Number(process.env.CLOCK_SHIFT_DAYS);
  expect(days).toBeGreaterThan(0);
  expect(typeof globalThis.__realDateNow).toBe("function");
  const shift = (t) => Math.round((t - globalThis.__realDateNow()) / 86_400_000);
  expect(shift(Date.now())).toBe(days);
  expect(shift(new Date().getTime())).toBe(days);
  console.log(`clock-shift control: worker clock ${days} days ahead`);
});
