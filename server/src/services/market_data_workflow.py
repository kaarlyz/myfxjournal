#!/usr/bin/env python3
"""Unified ReplayFX market data workflow integrated with dukascopydownload.

Subcommands:
  import  Convert an existing CSV/CSV.GZ/Parquet file into server/data/market-data/
          with UTC normalization, atomic write, and DuckDB post-validation.
  fetch   Download market data using the sibling dukascopydownload repo (run.py --cli,
          with built-in Cloudflare DoH & cross-OS venv), then convert and verify it.
  status  Inspect Python dependencies, installed Parquet datasets, and optional
          dukascopydownload source health (--check-sources).

Exit codes:
  0  Success (warnings may still be printed)
  1  Download, conversion, or validation error
  2  Missing prerequisite, invalid arguments, or downloader repo not found
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

SERVICE_DIR = Path(__file__).resolve().parent
SERVER_DIR = SERVICE_DIR.parent.parent
PROJECT_ROOT = SERVER_DIR.parent
DATA_DIR = SERVER_DIR / "data" / "market-data"
CONVERTER_SCRIPT = SERVICE_DIR / "data_converter.py"
PARQUET_SERVICE_SCRIPT = SERVICE_DIR / "parquetTickService.py"

sys.path.insert(0, str(SERVICE_DIR))

KNOWN_TIMEFRAMES = {"TICK", "TICKS", "S1", "M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1", "MN", "MN1"}
KNOWN_TZ_TOKENS = {"wib", "wita", "wit", "est", "edt", "utc", "gmt"}
DUKASCOPY_SOURCES = {"dukascopy", "histdata", "binance", "binance_futures", "yahoo"}


def _eprint(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def _format_wib(utc_iso: str | None) -> str | None:
    if not utc_iso:
        return None
    try:
        parsed = dt.datetime.fromisoformat(utc_iso.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.timezone.utc)
        wib = parsed.astimezone(dt.timezone.utc) + dt.timedelta(hours=7)
        return wib.strftime("%Y-%m-%d %H:%M:%S WIB")
    except ValueError:
        return None


def _check_python_deps() -> tuple[bool, dict[str, Any]]:
    info: dict[str, Any] = {
        "python": sys.version.split()[0],
        "executable": sys.executable,
        "venv": sys.prefix != sys.base_prefix,
        "duckdb": None,
        "pyarrow": None,
    }
    missing: list[str] = []
    try:
        import duckdb  # type: ignore
        info["duckdb"] = getattr(duckdb, "__version__", "installed")
    except ImportError:
        missing.append("duckdb")
    try:
        import pyarrow  # type: ignore
        info["pyarrow"] = getattr(pyarrow, "__version__", "installed")
    except ImportError:
        missing.append("pyarrow")
    info["missing"] = missing
    return len(missing) == 0, info


def find_downloader_dir(explicit: str | None = None) -> Path | None:
    candidates: list[Path] = []
    if explicit:
        candidates.append(Path(explicit).expanduser())
    env_dir = os.environ.get("DUKASCOPY_DOWNLOADER_DIR", "").strip()
    if env_dir:
        candidates.append(Path(env_dir).expanduser())
    candidates.extend([
        PROJECT_ROOT.parent / "dukascopydownload",
        Path.home() / "dukascopydownload",
    ])
    for cand in candidates:
        resolved = cand.resolve()
        if (resolved / "run.py").is_file() and (resolved / "scripts" / "download.py").is_file():
            return resolved
    return None


def infer_metadata_from_filename(input_path: Path) -> dict[str, str | None]:
    """Infer symbol, timeframe, and timezone from dukascopydownload or common filenames.

    Example: btcusd_dukascopy_m1_bid_wib_2025-12-20_2026-12-20.csv
      -> symbol=BTCUSD, timeframe=M1, timezone=wib
    """
    name = input_path.name
    for ext in (".csv.gz", ".parquet", ".jsonl", ".csv", ".pq"):
        if name.lower().endswith(ext):
            name = name[: -len(ext)]
            break
    tokens = [t for t in re.split(r"[_\-\s]+", name) if t]
    symbol: str | None = None
    timeframe: str | None = None
    timezone: str | None = None

    if tokens:
        raw_sym = tokens[0].upper()
        # Strip trailing _perp style artifacts if any; keep alphanumeric symbol
        clean_sym = re.sub(r"[^A-Z0-9]", "", raw_sym)
        if clean_sym and clean_sym not in KNOWN_TIMEFRAMES:
            symbol = clean_sym

    for tok in tokens[1:]:
        up = tok.upper()
        lo = tok.lower()
        if timeframe is None and up in KNOWN_TIMEFRAMES:
            timeframe = "Tick" if up in ("TICK", "TICKS") else up
        elif timezone is None and lo in KNOWN_TZ_TOKENS:
            timezone = lo

    return {"symbol": symbol, "timeframe": timeframe, "timezone": timezone}


def resolve_output_path(symbol: str, timeframe: str, explicit_output: str | None = None) -> Path:
    if explicit_output:
        return Path(explicit_output).expanduser().resolve()
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    tf_norm = "Tick" if timeframe.upper() in ("TICK", "TICKS") else timeframe.upper()
    return DATA_DIR / f"{symbol.upper()}_{tf_norm}.parquet"


def verify_parquet_file(parquet_path: Path, symbol: str) -> dict[str, Any]:
    """Validate schema, row count, price sanity, and UTC/WIB bounds with DuckDB."""
    if not parquet_path.is_file():
        return {"ok": False, "path": str(parquet_path), "issues": [f"Parquet file missing: {parquet_path}"]}
    import duckdb  # type: ignore

    result: dict[str, Any] = {
        "ok": False,
        "path": str(parquet_path),
        "filename": parquet_path.name,
        "symbol": symbol.upper(),
        "sizeMB": round(parquet_path.stat().st_size / (1024 * 1024), 3),
        "columns": [],
        "rows": 0,
        "dateFromUtc": None,
        "dateToUtc": None,
        "dateFromWib": None,
        "dateToWib": None,
        "badPrices": 0,
        "issues": [],
    }
    con = duckdb.connect()
    try:
        escaped = str(parquet_path).replace("'", "''")
        cols_info = con.execute(f"DESCRIBE SELECT * FROM '{escaped}' LIMIT 1").fetchall()
        cols = [c[0] for c in cols_info]
        cols_lower = {c.lower(): c for c in cols}
        result["columns"] = cols

        issues: list[str] = []
        is_tick = "tick" in parquet_path.name.lower() or ("bid" in cols_lower and "open" not in cols_lower)
        time_col = next((cols_lower[k] for k in ("timestamp_ms", "time", "dt", "datetime", "timestamp", "date") if k in cols_lower), None)
        if not time_col:
            issues.append("Missing timestamp column")

        if is_tick:
            if "bid" not in cols_lower and "bidprice" not in cols_lower and "price" not in cols_lower:
                issues.append("Tick file missing 'bid' column")
            if "ask" not in cols_lower and "askprice" not in cols_lower and "price" not in cols_lower:
                issues.append("Tick file missing 'ask' column")
        else:
            for req in ("open", "high", "low", "close"):
                if req not in cols_lower:
                    issues.append(f"OHLC file missing '{req}' column")

        if time_col:
            if time_col.lower() == "timestamp_ms":
                row = con.execute(
                    f"SELECT epoch_ms(MIN({time_col})), epoch_ms(MAX({time_col})), COUNT(*) FROM '{escaped}'"
                ).fetchone()
            else:
                row = con.execute(
                    f"SELECT MIN({time_col}), MAX({time_col}), COUNT(*) FROM '{escaped}'"
                ).fetchone()
            if row:
                d_from, d_to, cnt = row
                result["rows"] = int(cnt or 0)
                if d_from is not None:
                    iso_from = d_from.isoformat() if hasattr(d_from, "isoformat") else str(d_from)
                    result["dateFromUtc"] = iso_from if iso_from.endswith("Z") else iso_from + "Z"
                    result["dateFromWib"] = _format_wib(result["dateFromUtc"])
                if d_to is not None:
                    iso_to = d_to.isoformat() if hasattr(d_to, "isoformat") else str(d_to)
                    result["dateToUtc"] = iso_to if iso_to.endswith("Z") else iso_to + "Z"
                    result["dateToWib"] = _format_wib(result["dateToUtc"])

        if result["rows"] <= 0:
            issues.append("Parquet file contains 0 rows")

        if not issues:
            if is_tick:
                bid_c = cols_lower.get("bid") or cols_lower.get("bidprice") or cols_lower.get("price")
                ask_c = cols_lower.get("ask") or cols_lower.get("askprice") or cols_lower.get("price")
                bad = con.execute(
                    f"SELECT COUNT(*) FROM '{escaped}' WHERE {bid_c} IS NULL OR {ask_c} IS NULL OR isnan({bid_c}) OR isnan({ask_c}) OR {bid_c} <= 0 OR {ask_c} <= 0"
                ).fetchone()[0]
            else:
                bad = con.execute(
                    f"SELECT COUNT(*) FROM '{escaped}' WHERE open IS NULL OR high IS NULL OR low IS NULL OR close IS NULL OR isnan(open) OR isnan(high) OR isnan(low) OR isnan(close) OR open <= 0 OR high <= 0 OR low <= 0 OR close <= 0"
                ).fetchone()[0]
            result["badPrices"] = int(bad or 0)
            if result["badPrices"] > 0:
                issues.append(f"Found {result['badPrices']:,} rows with NULL/NaN/non-positive prices")

        result["issues"] = issues
        result["ok"] = len(issues) == 0
        return result
    except Exception as exc:
        result["issues"] = [f"DuckDB validation error: {exc}"]
        result["ok"] = False
        return result
    finally:
        con.close()


def run_import(
    input_file: Path,
    symbol: str | None = None,
    timeframe: str | None = None,
    timezone: str | None = None,
    output: str | None = None,
    quiet: bool = False,
) -> dict[str, Any]:
    deps_ok, deps = _check_python_deps()
    if not deps_ok:
        return {
            "ok": False,
            "exitCode": 2,
            "stage": "preflight",
            "error": f"Missing Python packages: {', '.join(deps['missing'])}. Install with: {sys.executable} -m pip install -r requirements.txt",
        }

    if not input_file.is_file():
        return {
            "ok": False,
            "exitCode": 2,
            "stage": "preflight",
            "error": f"Input file not found: {input_file}",
        }
    if input_file.stat().st_size == 0:
        return {
            "ok": False,
            "exitCode": 1,
            "stage": "preflight",
            "error": f"Input file is empty: {input_file}",
        }

    inferred = infer_metadata_from_filename(input_file)
    eff_symbol = (symbol or inferred["symbol"] or "").strip().upper()
    if not eff_symbol:
        return {
            "ok": False,
            "exitCode": 2,
            "stage": "preflight",
            "error": "Could not infer symbol from filename. Pass --symbol (e.g. --symbol BTCUSD).",
        }
    eff_tf = (timeframe or inferred["timeframe"] or "M1").strip()
    eff_tf = "Tick" if eff_tf.upper() in ("TICK", "TICKS") else eff_tf.upper()
    eff_tz = (timezone or inferred["timezone"] or "auto").strip().lower()
    output_path = resolve_output_path(eff_symbol, eff_tf, output)

    if not quiet:
        _eprint(f"[workflow] Importing {input_file.name}")
        _eprint(f"           symbol={eff_symbol} | timeframe={eff_tf} | timezone={eff_tz} -> UTC")
        _eprint(f"           output={output_path}")

    cmd = [
        sys.executable,
        str(CONVERTER_SCRIPT),
        str(input_file),
        eff_symbol,
        "--timeframe",
        eff_tf,
        "--timezone",
        eff_tz,
        "--output",
        str(output_path),
        "--json",
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.stderr and not quiet:
        for line in proc.stderr.splitlines():
            if line.strip():
                _eprint(f"  {line}")

    conv_summary: dict[str, Any] | None = None
    last_line = next((ln.strip() for ln in reversed(proc.stdout.splitlines()) if ln.strip()), "")
    if last_line:
        try:
            conv_summary = json.loads(last_line)
        except json.JSONDecodeError:
            conv_summary = None

    if proc.returncode != 0 or not conv_summary or not conv_summary.get("ok"):
        err_msg = (conv_summary or {}).get("error") or proc.stderr.strip() or f"data_converter exited with code {proc.returncode}"
        return {
            "ok": False,
            "exitCode": 1,
            "stage": "convert",
            "error": err_msg,
            "converter": conv_summary,
        }

    verification = verify_parquet_file(output_path, eff_symbol)
    if not verification["ok"]:
        return {
            "ok": False,
            "exitCode": 1,
            "stage": "verify",
            "error": "; ".join(verification["issues"]),
            "converter": conv_summary,
            "verification": verification,
        }

    return {
        "ok": True,
        "exitCode": 0,
        "symbol": eff_symbol,
        "timeframe": eff_tf,
        "sourceTz": conv_summary.get("source_tz"),
        "outputFile": str(output_path),
        "converter": conv_summary,
        "verification": verification,
        "warnings": conv_summary.get("issues", []),
    }


def _print_import_result(result: dict[str, Any]) -> None:
    if not result["ok"]:
        _eprint(f"[ERROR] Stage={result.get('stage', 'unknown')}: {result.get('error')}")
        return
    ver = result["verification"]
    print("=" * 64)
    print(f"[OK] ReplayFX dataset ready: {result['symbol']} ({result['timeframe']})")
    print(f"  File       : {result['outputFile']} ({ver['sizeMB']:.2f} MB)")
    print(f"  Rows       : {ver['rows']:,} (source TZ: {result['sourceTz']} -> UTC)")
    print(f"  Range UTC  : {ver['dateFromUtc']} -> {ver['dateToUtc']}")
    print(f"  Range WIB  : {ver['dateFromWib']} -> {ver['dateToWib']}")
    print("  Validation : DuckDB schema & price sanity PASSED")
    if result.get("warnings"):
        print("  Warnings   :")
        for w in result["warnings"]:
            print(f"    - {w}")
    print("  Next step  : Restart `npm run dev` (if running) and open http://localhost:3000/backtest")
    print("=" * 64)


def cmd_import(args: argparse.Namespace) -> int:
    result = run_import(
        Path(args.input_file).expanduser().resolve(),
        symbol=args.symbol,
        timeframe=args.timeframe,
        timezone=args.timezone,
        output=args.output,
        quiet=args.json,
    )
    if args.json:
        print(json.dumps(result, indent=2))
    else:
        _print_import_result(result)
    return int(result["exitCode"])


def cmd_fetch(args: argparse.Namespace) -> int:
    deps_ok, deps = _check_python_deps()
    if not deps_ok:
        err = {
            "ok": False,
            "exitCode": 2,
            "stage": "preflight",
            "error": f"Missing Python packages: {', '.join(deps['missing'])}. Install with: {sys.executable} -m pip install -r requirements.txt",
        }
        if args.json:
            print(json.dumps(err, indent=2))
        else:
            _eprint(f"[ERROR] {err['error']}")
        return 2

    downloader_dir = find_downloader_dir(args.downloader_dir)
    if downloader_dir is None:
        err = {
            "ok": False,
            "exitCode": 2,
            "stage": "preflight",
            "error": (
                "dukascopydownload repo not found. Clone it next to myfxjournal "
                "(e.g. ../dukascopydownload) or pass --downloader-dir / set DUKASCOPY_DOWNLOADER_DIR."
            ),
        }
        if args.json:
            print(json.dumps(err, indent=2))
        else:
            _eprint(f"[ERROR] {err['error']}")
        return 2

    dl_tf = args.timeframe.strip().lower()
    replay_tf = "Tick" if dl_tf == "tick" else dl_tf.upper()
    replay_symbol = (args.symbol or args.instrument).strip().upper()
    replay_symbol = re.sub(r"[^A-Z0-9]", "", replay_symbol)
    if not replay_symbol:
        _eprint("[ERROR] Invalid symbol name.")
        return 2

    keep_raw = bool(args.keep_raw or args.append)
    raw_dir = DATA_DIR / "raw"
    tmp_ctx = None
    if keep_raw:
        raw_dir.mkdir(parents=True, exist_ok=True)
        raw_path = raw_dir / f"{replay_symbol.lower()}_{args.source}_{dl_tf}_{args.price_type}_utc_{args.date_from}_{args.date_to}.csv.gz"
    else:
        tmp_ctx = tempfile.TemporaryDirectory(prefix="replayfx_dl_")
        raw_path = Path(tmp_ctx.name) / f"{replay_symbol.lower()}_{dl_tf}.csv.gz"

    try:
        cmd = [
            sys.executable,
            str(downloader_dir / "run.py"),
            "--cli",
            "--source",
            args.source,
            "--instrument",
            args.instrument,
            "--timeframe",
            dl_tf,
            "--price-type",
            args.price_type,
            "--from",
            args.date_from,
            "--to",
            args.date_to,
            "--timezone",
            "utc",
            "--format",
            "csv.gz",
            "--output",
            str(raw_path),
        ]
        if args.doh:
            cmd.extend(["--doh", args.doh])
        if args.proxy:
            cmd.extend(["--proxy", args.proxy])
        if args.append:
            cmd.append("--append")

        if not args.json:
            _eprint(f"[workflow] Fetching via {downloader_dir}/run.py ({args.source}: {args.instrument} {dl_tf} {args.date_from}..{args.date_to})")

        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )
        route_info: dict[str, Any] | None = None
        quality_info: dict[str, Any] | None = None
        dl_warnings: list[str] = []
        dl_error: str | None = None

        assert proc.stdout is not None
        for raw_line in proc.stdout:
            line = raw_line.strip()
            if not line:
                continue
            try:
                ev = json.loads(line)
            except json.JSONDecodeError:
                if not args.json:
                    _eprint(f"  [dl] {line}")
                continue
            etype = ev.get("type")
            if etype == "route":
                route_info = {"source": ev.get("source"), "instrument": ev.get("instrument")}
                if not args.json:
                    _eprint(f"  [route] {ev.get('source')} -> {ev.get('instrument')}")
            elif etype == "progress" and not args.json:
                _eprint(
                    f"  [dl {ev.get('chunk')}/{ev.get('totalChunks')}] "
                    f"{ev.get('chunkFrom')}..{ev.get('chunkTo')} (+{ev.get('rowsAdded', 0):,} rows)"
                )
            elif etype == "warning":
                msg = str(ev.get("message", ""))
                dl_warnings.append(msg)
                if not args.json:
                    _eprint(f"  [WARN] {msg}")
            elif etype == "quality":
                quality_info = ev
            elif etype == "error":
                dl_error = str(ev.get("message", "Unknown downloader error"))
                if not args.json:
                    _eprint(f"  [ERROR] {dl_error}")

        stderr_text = proc.stderr.read().strip() if proc.stderr else ""
        rc = proc.wait()
        if rc != 0 or dl_error:
            err = {
                "ok": False,
                "exitCode": 1,
                "stage": "download",
                "error": dl_error or stderr_text or f"dukascopydownload exited with code {rc}",
                "route": route_info,
                "warnings": dl_warnings,
            }
            if args.json:
                print(json.dumps(err, indent=2))
            else:
                _eprint(f"[ERROR] Download failed: {err['error']}")
                _eprint("        Existing Parquet files were NOT modified.")
            return 1

        result = run_import(
            raw_path,
            symbol=replay_symbol,
            timeframe=replay_tf,
            timezone="utc",
            output=args.output,
            quiet=args.json,
        )
        result["download"] = {
            "downloaderDir": str(downloader_dir),
            "route": route_info,
            "quality": quality_info,
            "warnings": dl_warnings,
            "rawFile": str(raw_path) if keep_raw else None,
        }
        if args.json:
            print(json.dumps(result, indent=2))
        else:
            _print_import_result(result)
            if keep_raw:
                print(f"  Raw archive: {raw_path}")
        return int(result["exitCode"])
    finally:
        if tmp_ctx is not None:
            tmp_ctx.cleanup()


def cmd_status(args: argparse.Namespace) -> int:
    deps_ok, deps = _check_python_deps()
    downloader_dir = find_downloader_dir(args.downloader_dir)
    duka_node_ver: str | None = None
    if downloader_dir:
        pkg = downloader_dir / "node_modules" / "dukascopy-node" / "package.json"
        if pkg.is_file():
            try:
                duka_node_ver = json.loads(pkg.read_text(encoding="utf-8")).get("version")
            except (OSError, json.JSONDecodeError):
                pass

    datasets: list[dict[str, Any]] = []
    all_valid = True
    if DATA_DIR.is_dir():
        for pf in sorted(DATA_DIR.glob("*.parquet")):
            stem = pf.stem
            if stem.endswith("_Tick_Parquet"):
                sym = stem[:-13]
            elif "_" in stem:
                sym = stem.rsplit("_", 1)[0]
            else:
                sym = stem
            if deps_ok:
                info = verify_parquet_file(pf, sym)
            else:
                info = {
                    "ok": False,
                    "filename": pf.name,
                    "symbol": sym.upper(),
                    "sizeMB": round(pf.stat().st_size / (1024 * 1024), 3),
                    "issues": ["Cannot inspect without duckdb/pyarrow"],
                }
            if not info["ok"]:
                all_valid = False
            datasets.append(info)

    doctor_report: dict[str, Any] | None = None
    doctor_ok = True
    if args.check_sources:
        if downloader_dir is None:
            doctor_ok = False
        else:
            proc = subprocess.run(
                [sys.executable, str(downloader_dir / "run.py"), "--doctor", "--json"],
                capture_output=True,
                text=True,
            )
            if proc.returncode == 0:
                try:
                    doctor_report = json.loads(proc.stdout)
                except json.JSONDecodeError:
                    doctor_ok = False
            else:
                doctor_ok = False

    payload = {
        "ok": deps_ok and all_valid and doctor_ok,
        "python": deps,
        "dataDir": str(DATA_DIR),
        "datasets": datasets,
        "downloaderDir": str(downloader_dir) if downloader_dir else None,
        "dukascopyNodeVersion": duka_node_ver,
        "sourceDoctor": doctor_report,
    }
    if args.json:
        print(json.dumps(payload, indent=2))
        return 0 if payload["ok"] else 1

    venv_tag = "venv" if deps["venv"] else "system"
    print(f"Python       : {deps['python']} ({venv_tag})")
    print(f"duckdb       : {deps['duckdb'] or 'MISSING'}")
    print(f"pyarrow      : {deps['pyarrow'] or 'MISSING'}")
    if downloader_dir:
        print(f"Downloader   : {downloader_dir} (dukascopy-node={duka_node_ver or 'not installed'})")
    else:
        print("Downloader   : NOT FOUND (clone dukascopydownload beside myfxjournal or set DUKASCOPY_DOWNLOADER_DIR)")
    print(f"Data Dir     : {DATA_DIR}")
    print()
    if not datasets:
        print("Datasets     : (none yet)")
    else:
        print(f"{'FILE':<26} {'STATUS':<8} {'ROWS':>10} {'SIZE':>8}  RANGE (UTC)")
        print("-" * 92)
        for ds in datasets:
            st = "OK" if ds["ok"] else "INVALID"
            rows = f"{ds.get('rows', 0):,}"
            sz = f"{ds.get('sizeMB', 0):.2f}MB"
            rng = f"{(ds.get('dateFromUtc') or '-')[:16]} -> {(ds.get('dateToUtc') or '-')[:16]}"
            print(f"{ds['filename']:<26} {st:<8} {rows:>10} {sz:>8}  {rng}")
            for iss in ds.get("issues", []):
                print(f"  ! {iss}")
    if doctor_report:
        print()
        doh = doctor_report.get("doh") or {}
        print(f"CF DoH       : mode={doh.get('mode')} | {'OK' if doh.get('ok') else doh.get('detail')} ({doh.get('latencyMs', 0)} ms)")
        for src in doctor_report.get("sources", []):
            st = "OK" if src.get("ok") else "FAIL"
            print(f"  {src['source']:<16} {st:<6} {src.get('latencyMs', 0):>5} ms  {src.get('detail')}")
    elif args.check_sources and not doctor_ok:
        _eprint("[WARN] Could not run dukascopydownload --doctor.")

    return 0 if payload["ok"] else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="ReplayFX market data workflow integrated with dukascopydownload")
    sub = parser.add_subparsers(dest="command", required=True)

    p_imp = sub.add_parser("import", help="Convert CSV/CSV.GZ/Parquet into ReplayFX Parquet and verify with DuckDB")
    p_imp.add_argument("input_file", help="Path to CSV, CSV.GZ, or Parquet file")
    p_imp.add_argument("--symbol", "-s", help="ReplayFX symbol (auto-inferred from filename if omitted)")
    p_imp.add_argument("--timeframe", "-t", help="M1, M5, H1, D1, or Tick (auto-inferred from filename if omitted)")
    p_imp.add_argument("--timezone", "--tz", help="Source timezone for naive timestamps (auto, utc, wib, est, +7, -5)")
    p_imp.add_argument("--output", "-o", help="Explicit output path")
    p_imp.add_argument("--json", action="store_true", help="Emit JSON output")
    p_imp.set_defaults(func=cmd_import)

    p_fetch = sub.add_parser("fetch", help="Download via dukascopydownload, convert to Parquet, and verify")
    p_fetch.add_argument("--source", default="auto", choices=["auto", *sorted(DUKASCOPY_SOURCES)])
    p_fetch.add_argument("--instrument", "-i", required=True, help="Symbol for dukascopydownload (e.g. btcusd, xauusd, eurusd)")
    p_fetch.add_argument("--symbol", "-s", help="Target ReplayFX symbol name (defaults to --instrument uppercased)")
    p_fetch.add_argument("--timeframe", "-t", default="m1", help="m1, m5, m15, m30, h1, h4, d1, or tick")
    p_fetch.add_argument("--price-type", default="bid", choices=["bid", "ask", "both"])
    p_fetch.add_argument("--from", dest="date_from", required=True, help="Start date YYYY-MM-DD (UTC)")
    p_fetch.add_argument("--to", dest="date_to", required=True, help="End date YYYY-MM-DD (UTC)")
    p_fetch.add_argument("--doh", choices=["on", "auto", "off"], help="Override Cloudflare DoH mode")
    p_fetch.add_argument("--proxy", help="Optional HTTP/HTTPS proxy URL for this download")
    p_fetch.add_argument("--keep-raw", action="store_true", help="Save downloaded csv.gz in server/data/market-data/raw/")
    p_fetch.add_argument("--append", action="store_true", help="Incrementally append raw archive (implies --keep-raw)")
    p_fetch.add_argument("--output", "-o", help="Explicit Parquet output path")
    p_fetch.add_argument("--downloader-dir", help="Path to dukascopydownload repo")
    p_fetch.add_argument("--json", action="store_true", help="Emit JSON output")
    p_fetch.set_defaults(func=cmd_fetch)

    p_st = sub.add_parser("status", help="Inspect Python deps, installed Parquet datasets, and downloader health")
    p_st.add_argument("--check-sources", action="store_true", help="Run live dukascopydownload --doctor check")
    p_st.add_argument("--downloader-dir", help="Path to dukascopydownload repo")
    p_st.add_argument("--json", action="store_true", help="Emit JSON output")
    p_st.set_defaults(func=cmd_status)

    args = parser.parse_args()
    return int(args.func(args))


if __name__ == "__main__":
    raise SystemExit(main())
