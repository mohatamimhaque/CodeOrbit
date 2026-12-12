from collections import deque
import threading
import time
from typing import Deque, Dict
from fastapi import HTTPException, status


_lock = threading.Lock()
_buckets: Dict[str, Deque[float]] = {}
_MAX_KEYS = 5000


def check_rate_limit(key: str, max_requests: int, window_seconds: float) -> None:
    """Lightweight thread-safe in-memory sliding-window rate limiter."""
    now = time.monotonic()
    cutoff = now - window_seconds

    with _lock:
        if len(_buckets) > _MAX_KEYS:
            stale_keys = [k for k, dq in _buckets.items() if not dq or dq[-1] <= cutoff]
            for k in stale_keys:
                del _buckets[k]
            if len(_buckets) > _MAX_KEYS:
                oldest_key = min(_buckets.items(), key=lambda item: item[1][-1] if item[1] else 0.0)[0]
                del _buckets[oldest_key]

        dq = _buckets.get(key)
        if dq is None:
            dq = deque()
            _buckets[key] = dq

        while dq and dq[0] <= cutoff:
            dq.popleft()

        if len(dq) >= max_requests:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Rate limit exceeded. Please try again shortly.",
            )

        dq.append(now)


def reset_rate_limits() -> None:
    with _lock:
        _buckets.clear()
