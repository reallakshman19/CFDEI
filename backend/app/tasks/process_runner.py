"""Cancellation-independent subprocess polling; terminate complete process groups."""
from contextlib import ExitStack
import os
from pathlib import Path
import signal
import sys
import subprocess
import time

from app.job_state import check_cancel


def stop_process_group(proc):
    # Even when the launcher has exited, descendants may retain its process group.
    try:
        os.killpg(proc.pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        pass
    try:
        os.killpg(proc.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    proc.wait()


def run_commands(job_id, commands, *, on_line=None):
    """Run one or more solver participants; logs are real, on disk and cancellation is polled even while silent."""
    processes = []
    with ExitStack() as stack:
        try:
            for args, cwd, logfile in commands:
                check_cancel(job_id)
                logfile = Path(logfile)
                writer = stack.enter_context(logfile.open("wb"))
                # Wrapper owns the solver session and observes worker-parent loss.
                supervisor = Path(__file__).with_name("process_supervisor.py")
                proc = subprocess.Popen([sys.executable, str(supervisor), str(os.getpid()), *args],
                                        cwd=cwd, stdout=writer, stderr=subprocess.STDOUT,
                                        start_new_session=True)
                processes.append(proc)
            reader = stack.enter_context(Path(commands[0][2]).open("r", errors="replace")) if on_line else None
            while True:
                check_cancel(job_id)
                if reader:
                    # Limit one polling batch so an active solver cannot starve cancellation.
                    for _ in range(200):
                        line = reader.readline()
                        if not line:
                            break
                        on_line(line)
                statuses = [p.poll() for p in processes]
                if any(code not in (None, 0) for code in statuses):
                    raise RuntimeError(f"Solver process failed: {statuses}; inspect case logs")
                if all(code == 0 for code in statuses):
                    if reader:
                        for line in reader:
                            on_line(line)
                    check_cancel(job_id)
                    return
                time.sleep(.2)
        finally:
            for proc in processes:
                stop_process_group(proc)


def run_command(job_id, args, case_dir, name=None, on_line=None):
    log = Path(case_dir) / (name or f"log.{args[0]}")
    run_commands(job_id, [(args, None, log)], on_line=on_line)
    return log.read_text(errors="replace") if args[0] == "checkMesh" else None
