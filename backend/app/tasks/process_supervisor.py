"""Linux child supervisor: stop the entire solver session if its Celery parent dies."""
import os
import signal
import subprocess
import sys
import time


def main():
    parent_pid = int(sys.argv[1])
    stopped = False

    def stop(*_):
        nonlocal stopped
        stopped = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    if os.getppid() != parent_pid:
        return 125
    child = subprocess.Popen(sys.argv[2:], start_new_session=True)
    try:
        while child.poll() is None and not stopped and os.getppid() == parent_pid:
            time.sleep(.1)
        if not stopped and os.getppid() == parent_pid and child.poll() is not None:
            return child.returncode
        return 125
    finally:
        # Descendants can survive a launcher exit. Terminate the full session's process group.
        try:
            os.killpg(child.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
        try:
            child.wait(timeout=2)
        except subprocess.TimeoutExpired:
            pass
        try:
            os.killpg(child.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        child.wait()


if __name__ == "__main__":
    sys.exit(main())
