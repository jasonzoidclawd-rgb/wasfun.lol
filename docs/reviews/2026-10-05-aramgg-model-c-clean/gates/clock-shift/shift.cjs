// Clock-shift shim: with CLOCK_SHIFT_DAYS set, Date.now() and `new Date()` (no arguments) are shifted by that many
// days in this process and in the workers that inherit NODE_OPTIONS. Dates built from values are untouched.
// globalThis.__realDateNow keeps the real clock for the control test (control/shift.test.js).
const days = Number(process.env.CLOCK_SHIFT_DAYS || 0);
if (days) {
  const offset = days * 86_400_000;
  const RealDate = Date;
  function ShiftedDate(...args) {
    if (!new.target) return new RealDate(RealDate.now() + offset).toString();
    return args.length ? new RealDate(...args) : new RealDate(RealDate.now() + offset);
  }
  Object.setPrototypeOf(ShiftedDate, RealDate);
  ShiftedDate.prototype = RealDate.prototype;
  ShiftedDate.now = () => RealDate.now() + offset;
  globalThis.__realDateNow = () => RealDate.now();
  globalThis.Date = ShiftedDate;
}
