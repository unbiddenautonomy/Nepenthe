"""
Works out thirty studies with two published libraries, TA-Lib and pandas-ta-classic, for `tests/study.test.ts` to compare with.
Run it when a study is added or a series changes:

    pip install TA-Lib==0.8.4 pandas-ta-classic==0.9.0
    node scripts/reference/series.ts | python scripts/reference/make.py > tests/reference.json

A few studies are put together here from the libraries' own parts, where neither has the whole.
"""
import json, sys
import numpy as np, pandas as pd, talib, pandas_ta_classic as ta

EVERY, TAIL = 19, 12


def studies(f):
    o, h, l, c, v = (f[k] for k in ("open", "high", "low", "close", "volume"))
    middle = (h + l + c) / 3
    kc_mid, kc_wide = talib.EMA(c, 20), 2 * talib.ATR(h, l, c, 10)
    upper, mid, lower = talib.BBANDS(c, 20, 2, 2)
    day = pd.Series(f.index.date, index=f.index)
    vwap = ta.vwap(h, l, c, v)
    spread = np.sqrt(((middle ** 2 * v).groupby(day).cumsum() / v.groupby(day).cumsum() - vwap ** 2).clip(lower=0))
    cloud = ta.ichimoku(h, l, c)
    k, d = talib.STOCH(h, l, c, 14, 3, 0, 3, 0)
    soft = ta.stochrsi(c)
    macd = talib.MACD(c)
    up, down = talib.AROON(h, l, 14)[::-1]
    gaps = np.diff(f.index.asi8) / 1e9 if f.index.unit == "ns" else np.diff(f.index.astype("datetime64[ns]").asi8) / 1e9
    gap = gaps.min()
    year = 252 if gap >= 86400 else 252 * int(np.ceil(375 * 60 / gap))
    return {
        "SMA": [talib.SMA(c, 50)], "EMA": [talib.EMA(c, 20)], "WMA": [talib.WMA(c, 20)], "HMA": [ta.hma(c, 20)], "VWMA": [ta.vwma(c, v, 20)],
        "VWAP": [vwap, vwap + spread, vwap - spread] if gap < 86400 else None,
        "BB": [mid, upper, lower], "KC": [kc_mid, kc_mid + kc_wide, kc_mid - kc_wide],
        "DC": [talib.MAX(h, 20), talib.MIDPRICE(h, l, 20), talib.MIN(l, 20)], "ST": [ta.supertrend(h, l, c, 10, 3).iloc[:, 0]], "SAR": [talib.SAR(h, l, 0.02, 0.2)],
        "ICH": [cloud["ITS_9"], cloud["IKS_26"], cloud["ISA_9"].shift(-26), cloud["ISB_26"].shift(-26)],
        "RSI": [talib.RSI(c, 14)], "STOCH": [k, d], "SRSI": [soft.iloc[:, 0], soft.iloc[:, 1]], "MACD": list(macd), "CCI": [talib.CCI(h, l, c, 20)], "WPR": [talib.WILLR(h, l, c, 14)],
        "ROC": [talib.ROC(c, 10)], "ADX": [talib.ADX(h, l, c, 14), talib.PLUS_DI(h, l, c, 14), talib.MINUS_DI(h, l, c, 14)], "AROON": [up, down], "AO": [ta.ao(h, l)],
        "ATR": [talib.ATR(h, l, c, 14)], "BBW": [100 * (upper - lower) / mid], "HV": [np.log(c / c.shift(1)).rolling(20).std() * np.sqrt(year) * 100], "CHOP": [ta.chop(h, l, c, 14)],
        "VOL": [v, talib.SMA(v, 20)], "OBV": [talib.OBV(c, v)], "CMF": [ta.cmf(h, l, c, v, length=20)], "MFI": [talib.MFI(h, l, c, v, 14)],
    }


out = {"made with": f"TA-Lib {talib.__version__} and pandas-ta-classic {ta.version}", "series": {}}
for name, rows in json.load(sys.stdin).items():
    frame = pd.DataFrame(rows, columns=["time", "open", "high", "low", "close", "volume"]).astype(float)
    frame.index = pd.to_datetime(frame.pop("time"), unit="s")
    n = len(frame)
    at = sorted({*range(0, n, EVERY), *range(n - TAIL, n)})
    found = {k: [[None if pd.isna(x := float(np.asarray(line)[i])) else round(x, 9) for i in at] for line in lines] for k, lines in studies(frame).items() if lines}
    out["series"][name] = {"bars": rows, "at": at, "studies": found}
json.dump(out, sys.stdout, separators=(",", ":"))
