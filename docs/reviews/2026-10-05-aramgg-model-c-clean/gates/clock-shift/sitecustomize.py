"""Clock-shift shim: with CLOCK_SHIFT_DAYS set, every wall-clock read (time.time, time.time_ns,
datetime.now/utcnow/today, date.today) in this interpreter and in the Python subprocesses that inherit PYTHONPATH is
shifted by that many days. Constructed dates, parsing and arithmetic are untouched; isinstance still recognises real
date and datetime objects. time._clock_shift_real_time keeps the real clock for the control (clock-shift.sh)."""
import os

_days = os.environ.get("CLOCK_SHIFT_DAYS")
if _days and float(_days):
    import datetime as _dt
    import time as _time

    _offset = float(_days) * 86400.0
    _real_time, _real_time_ns = _time.time, _time.time_ns
    _time._clock_shift_real_time = _real_time
    _time.time = lambda: _real_time() + _offset
    _time.time_ns = lambda: _real_time_ns() + int(_offset * 1_000_000_000)
    _RealDate, _RealDatetime = _dt.date, _dt.datetime

    class _DateMeta(type):
        def __instancecheck__(cls, obj):
            return isinstance(obj, _RealDate)

        def __subclasscheck__(cls, sub):
            return issubclass(sub, _RealDate)

    class _DatetimeMeta(type):
        def __instancecheck__(cls, obj):
            return isinstance(obj, _RealDatetime)

        def __subclasscheck__(cls, sub):
            return issubclass(sub, _RealDatetime)

    class date(_RealDate, metaclass=_DateMeta):
        @classmethod
        def today(cls):
            return _RealDate.fromtimestamp(_time.time())

    class datetime(_RealDatetime, metaclass=_DatetimeMeta):
        @classmethod
        def now(cls, tz=None):
            return _RealDatetime.fromtimestamp(_time.time(), tz)

        @classmethod
        def utcnow(cls):
            return _RealDatetime.fromtimestamp(_time.time(), _dt.timezone.utc).replace(tzinfo=None)

        @classmethod
        def today(cls):
            return _RealDatetime.fromtimestamp(_time.time())

    date.__module__ = datetime.__module__ = "datetime"
    _dt.date, _dt.datetime = date, datetime
