#!/usr/bin/env python3
"""
Download public monthly Exness tick ZIP archives from ticks.ex2archive.com,
aggregate ticks into M1 OHLC Parquet directly via DuckDB (exact BTCUSD_M1.parquet schema),
and atomically merge all completed months into server/data/market-data/{SYMBOL}_M1.parquet.

Schema:
  dt TIMESTAMP, timestamp_ms BIGINT, open DOUBLE, high DOUBLE, low DOUBLE, close DOUBLE, tickVolume BIGINT

Zero external dependencies beyond stdlib + duckdb (already installed in .venv).
"""

import argparse
import datetime
import json
import os
import shutil
import sys
import tempfile
import urllib.error
import urllib.request
import zipfile

import duckdb

SERVER_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DEFAULT_DATA_DIR = os.path.join(SERVER_DIR, "data", "market-data")


def emit(payload: dict) -> None:
    print(json.dumps(payload), flush=True)


def parse_ym(s: str) -> tuple[int, int]:
    parts = s.strip().split("-")
    if len(parts) != 2:
        raise ValueError(f"Expected YYYY-MM, got {s!r}")
    y, m = int(parts[0]), int(parts[1])
    if y < 2000 or y > 2100 or m < 1 or m > 12:
        raise ValueError(f"Invalid YYYY-MM: {s!r}")
    return y, m


def iter_months(start: tuple[int, int], end: tuple[int, int]):
    y, m = start
    ey, em = end
    while (y, m) <= (ey, em):
        yield y, m
        m += 1
        if m > 12:
            m = 1
            y += 1


def download_zip(url: str, dest_path: str, timeout: int = 60) -> tuple[bool, str, int]:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "ReplayFX-ArchiveImporter/1.0"},
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            total = int(resp.headers.get("Content-Length") or 0)
            with open(dest_path, "wb") as out:
                shutil.copyfileobj(resp, out, length=1024 * 1024)
            actual = os.path.getsize(dest_path)
            if total > 0 and actual < total:
                return False, f"Incomplete download ({actual}/{total})", actual
            return True, "OK", actual
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return False, "NOT_FOUND", 0
        return False, f"HTTP {e.code}", 0
    except Exception as e:
        return False, str(e), 0


def aggregate_csv_to_m1_parquet(con: duckdb.DuckDBPyConnection, csv_path: str, out_parquet: str) -> tuple[int, str, str]:
    """
    Exness CSV layout: "Exness","Symbol","Timestamp","Bid","Ask"
    Timestamp example: 2025-01-02 00:00:00.123Z
    Aggregate Bid ticks into 1-minute UTC OHLC bars matching BTCUSD_M1.parquet schema.
    """
    tmp_out = out_parquet + ".tmp"
    if os.path.exists(tmp_out):
        os.remove(tmp_out)

    csv_sql_path = csv_path.replace("'", "''")
    out_sql_path = tmp_out.replace("'", "''")

    # Use explicit column names + skip header row cleanly; strip trailing 'Z' before TRY_CAST to TIMESTAMP.
    query = f"""
        COPY (
            WITH raw AS (
                SELECT
                    TRY_CAST(REPLACE(TRIM(column2), 'Z', '') AS TIMESTAMP) AS ts,
                    TRY_CAST(column3 AS DOUBLE) AS bid
                FROM read_csv(
                    '{csv_sql_path}',
                    header=true,
                    auto_detect=false,
                    delim=',',
                    quote='"',
                    columns={{
                        'column0': 'VARCHAR',
                        'column1': 'VARCHAR',
                        'column2': 'VARCHAR',
                        'column3': 'VARCHAR',
                        'column4': 'VARCHAR'
                    }},
                    ignore_errors=true
                )
            ),
            clean AS (
                SELECT ts, bid
                FROM raw
                WHERE ts IS NOT NULL AND bid IS NOT NULL AND bid > 0
            ),
            bucketed AS (
                SELECT
                    time_bucket(INTERVAL '1 minute', ts) AS dt,
                    ts,
                    bid
                FROM clean
            )
            SELECT
                dt,
                CAST(epoch_ms(dt) AS BIGINT) AS timestamp_ms,
                FIRST(bid ORDER BY ts) AS open,
                MAX(bid) AS high,
                MIN(bid) AS low,
                LAST(bid ORDER BY ts) AS close,
                CAST(COUNT(*) AS BIGINT) AS tickVolume
            FROM bucketed
            GROUP BY dt
            ORDER BY dt
        ) TO '{out_sql_path}' (FORMAT PARQUET, COMPRESSION ZSTD);
    """
    con.execute(query)
    row = con.execute(f"SELECT COUNT(*), MIN(dt), MAX(dt) FROM read_parquet('{out_sql_path}')").fetchone()
    count = int(row[0] or 0)
    if count <= 0:
        if os.path.exists(tmp_out):
            os.remove(tmp_out)
        return 0, "", ""
    os.replace(tmp_out, out_parquet)
    d_min = row[1].isoformat() + "Z" if hasattr(row[1], "isoformat") else str(row[1])
    d_max = row[2].isoformat() + "Z" if hasattr(row[2], "isoformat") else str(row[2])
    return count, d_min, d_max


def merge_month_parquets(con: duckdb.DuckDBPyConnection, month_files: list[str], dest_parquet: str) -> tuple[int, str, str]:
    valid = [p for p in month_files if os.path.exists(p) and os.path.getsize(p) > 0]
    if not valid:
        return 0, "", ""
    tmp_dest = dest_parquet + ".merging.tmp"
    if os.path.exists(tmp_dest):
        os.remove(tmp_dest)
    list_sql = ", ".join("'" + p.replace("'", "''") + "'" for p in valid)
    tmp_sql = tmp_dest.replace("'", "''")

    con.execute(f"""
        COPY (
            SELECT
                dt,
                timestamp_ms,
                open,
                high,
                low,
                close,
                tickVolume
            FROM (
                SELECT
                    *,
                    ROW_NUMBER() OVER (PARTITION BY timestamp_ms ORDER BY tickVolume DESC) AS rn
                FROM read_parquet([{list_sql}])
            )
            WHERE rn = 1
            ORDER BY timestamp_ms
        ) TO '{tmp_sql}' (FORMAT PARQUET, COMPRESSION ZSTD);
    """)
    row = con.execute(f"SELECT COUNT(*), MIN(dt), MAX(dt) FROM read_parquet('{tmp_sql}')").fetchone()
    count = int(row[0] or 0)
    os.replace(tmp_dest, dest_parquet)
    d_min = row[1].isoformat() + "Z" if hasattr(row[1], "isoformat") else str(row[1])
    d_max = row[2].isoformat() + "Z" if hasattr(row[2], "isoformat") else str(row[2])
    return count, d_min, d_max


def main() -> int:
    parser = argparse.ArgumentParser(description="Import Exness public tick archives into M1 Parquet.")
    parser.add_argument("--symbol", required=True, help="Exact Exness archive symbol (e.g. XAUUSDc, XAUUSD, EURUSD)")
    parser.add_argument("--from", dest="date_from", required=True, help="Start month YYYY-MM")
    parser.add_argument("--to", dest="date_to", required=True, help="End month YYYY-MM")
    parser.add_argument("--data-dir", default=DEFAULT_DATA_DIR, help="Target market-data directory")
    parser.add_argument("--force", action="store_true", help="Re-download already cached monthly parquets")
    parser.add_argument("--json-progress", action="store_true", help="Emit JSONL progress lines")
    parser.add_argument("--merge-every", type=int, default=12, help="Refresh merged output parquet every N newly fetched months")
    args = parser.parse_args()

    sym = args.symbol.strip()
    out_sym = sym.upper()
    start_ym = parse_ym(args.date_from)
    end_ym = parse_ym(args.date_to)
    if start_ym > end_ym:
        raise ValueError("--from must be <= --to")

    os.makedirs(args.data_dir, exist_ok=True)
    cache_dir = os.path.join(args.data_dir, ".exness_m1_cache", out_sym)
    os.makedirs(cache_dir, exist_ok=True)
    dest_parquet = os.path.join(args.data_dir, f"{out_sym}_M1.parquet")

    months = list(iter_months(start_ym, end_ym))
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    cur_ym = (now_utc.year, now_utc.month)

    con = duckdb.connect()
    tmp_root = tempfile.mkdtemp(prefix=f"exness_{out_sym}_")
    total_months = len(months)
    done_months = 0
    downloaded_new = 0
    skipped_cached = 0
    not_found = 0
    errors: list[str] = []

    def report(event: str, **extra):
        if args.json_progress:
            emit({"event": event, "symbol": sym, "outSymbol": out_sym, "done": done_months, "total": total_months, **extra})
        else:
            msg = extra.get("message") or f"{event} ({done_months}/{total_months})"
            print(msg, flush=True)

    try:
        report("start", dest=dest_parquet, message=f"Starting Exness archive import for {sym} ({args.date_from} -> {args.date_to}, {total_months} months)")
        for y, m in months:
            month_tag = f"{y}_{m:02d}"
            month_pq = os.path.join(cache_dir, f"{out_sym}_{month_tag}_M1.parquet")
            is_current_month = (y, m) == cur_ym

            if os.path.exists(month_pq) and os.path.getsize(month_pq) > 0 and not args.force and not is_current_month:
                skipped_cached += 1
                done_months += 1
                report("month_cached", month=f"{y}-{m:02d}", message=f"[{done_months}/{total_months}] {y}-{m:02d} cached")
                continue

            url = f"https://ticks.ex2archive.com/ticks/{sym}/{y}/{m:02d}/Exness_{sym}_{y}_{m:02d}.zip"
            zip_path = os.path.join(tmp_root, f"{out_sym}_{month_tag}.zip")
            extract_dir = os.path.join(tmp_root, f"x_{month_tag}")
            os.makedirs(extract_dir, exist_ok=True)

            report("month_downloading", month=f"{y}-{m:02d}", message=f"[{done_months + 1}/{total_months}] Downloading {sym} {y}-{m:02d}...")
            ok, reason, size_bytes = download_zip(url, zip_path)
            if not ok:
                shutil.rmtree(extract_dir, ignore_errors=True)
                if reason == "NOT_FOUND":
                    not_found += 1
                    done_months += 1
                    report("month_missing", month=f"{y}-{m:02d}", message=f"[{done_months}/{total_months}] {y}-{m:02d} not found (404)")
                    continue
                errors.append(f"{y}-{m:02d}: {reason}")
                done_months += 1
                report("month_error", month=f"{y}-{m:02d}", error=reason, message=f"[{done_months}/{total_months}] {y}-{m:02d} ERROR: {reason}")
                continue

            try:
                with zipfile.ZipFile(zip_path, "r") as zf:
                    csv_names = [n for n in zf.namelist() if n.lower().endswith(".csv")]
                    if not csv_names:
                        raise RuntimeError("ZIP contains no CSV")
                    extracted = zf.extract(csv_names[0], path=extract_dir)
                rows, d_min, d_max = aggregate_csv_to_m1_parquet(con, extracted, month_pq)
                downloaded_new += 1
                done_months += 1
                report(
                    "month_done",
                    month=f"{y}-{m:02d}",
                    rows=rows,
                    zipBytes=size_bytes,
                    dateFrom=d_min,
                    dateTo=d_max,
                    message=f"[{done_months}/{total_months}] {y}-{m:02d} OK: {rows:,} M1 bars ({size_bytes/1e6:.1f} MB zip)",
                )
            except Exception as e:
                errors.append(f"{y}-{m:02d}: {e}")
                done_months += 1
                report("month_error", month=f"{y}-{m:02d}", error=str(e), message=f"[{done_months}/{total_months}] {y}-{m:02d} PARSE ERROR: {e}")
            finally:
                if os.path.exists(zip_path):
                    os.remove(zip_path)
                shutil.rmtree(extract_dir, ignore_errors=True)

            if args.merge_every > 0 and downloaded_new > 0 and (downloaded_new % args.merge_every == 0):
                all_cached = sorted(
                    os.path.join(cache_dir, f) for f in os.listdir(cache_dir) if f.endswith("_M1.parquet")
                )
                m_rows, m_min, m_max = merge_month_parquets(con, all_cached, dest_parquet)
                report("merged_partial", totalRows=m_rows, dateFrom=m_min, dateTo=m_max, message=f"Merged {m_rows:,} M1 bars ({m_min} -> {m_max})")

        all_cached = sorted(
            os.path.join(cache_dir, f) for f in os.listdir(cache_dir) if f.endswith("_M1.parquet")
        )
        m_rows, m_min, m_max = merge_month_parquets(con, all_cached, dest_parquet)
        size_mb = os.path.getsize(dest_parquet) / (1024 * 1024) if os.path.exists(dest_parquet) else 0.0
        report(
            "complete",
            dest=dest_parquet,
            totalRows=m_rows,
            sizeMb=round(size_mb, 2),
            dateFrom=m_min,
            dateTo=m_max,
            downloadedNew=downloaded_new,
            skippedCached=skipped_cached,
            notFound=not_found,
            errors=errors,
            message=f"DONE: {m_rows:,} M1 bars ({size_mb:.2f} MB) | {m_min} -> {m_max} | new={downloaded_new} cached={skipped_cached} 404={not_found} err={len(errors)}",
        )
        return 0 if m_rows > 0 else 1
    finally:
        shutil.rmtree(tmp_root, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
