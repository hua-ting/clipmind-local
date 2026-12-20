"""Smoke test the learning-only container and its persisted account across restart."""
import argparse
import json
import os
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen


def check(base, action, password):
    def fetch(path, body=None, expected=(200,)):
        req = Request(base+path, data=None if body is None else json.dumps(body).encode(),
                      headers={"Content-Type": "application/json", "X-ClipMind": "local"})
        try:
            response = urlopen(req, timeout=6)
        except HTTPError as exc:
            response = exc
        with response:
            assert response.status in expected, (path, response.status)
            if path.endswith(("/login", "/register")):
                assert "CLIPMINDCLASSROOM=" in response.headers.get("Set-Cookie", "")
            return response.read()

    for _ in range(60):
        try:
            assert json.loads(fetch("/api/community/session"))["username"] == ""
            break
        except OSError:
            time.sleep(1)
    else:
        raise TimeoutError("classroom was not ready")
    assert b'data-studio="off"' in fetch("/")
    assert b'data-offline="true"' in fetch("/offline.html")
    assert b"clipmind-lessons" in fetch("/sw.js")
    assert json.loads(fetch("/manifest.webmanifest"))["start_url"] == "/#discover"
    fetch("/studio.html", expected=(401, 403))
    fetch("/api/media", expected=(401, 403))
    user = json.loads(fetch("/api/community/session/"+action,
                            {"username": "classmate", "password": password}, (200, 201)))
    assert user["username"] == "classmate"
    print("PASS classroom shell, public assets, studio isolation and", action)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["register", "login"])
    args = parser.parse_args()
    check("http://127.0.0.1:18732", args.action, os.environ["CLASSROOM_TEST_PASSWORD"])
