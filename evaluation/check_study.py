"""Local integration test. Only the explicit --generate option invokes Ollama."""

import json
import sys
from http.client import HTTPConnection


def call(path, body=None):
    conn = HTTPConnection("127.0.0.1", 18731, timeout=130)
    try:
        conn.request(
            "POST" if body else "GET",
            "/api/study/" + path,
            json.dumps(body) if body else None,
            {"Content-Type": "application/json", "X-ClipMind": "local"},
        )
        response = conn.getresponse()
        return response.status, json.loads(response.read())
    finally:
        conn.close()


for request in [
    dict(provider="deepseek", model="deepseek-flash", text="示例", confirmed=False),
    dict(provider="deepseek", model="deepseek-flash", text="示例", confirmed=True),
    dict(provider="ollama", text="字" * 2201),
    dict(provider="ollama", text=" "),
    dict(provider="unknown", text="示例"),
]:
    assert call("notes", request)[0] == 400
print("PASS input validation, cloud consent and missing key")
if "--generate" in sys.argv:
    status, data = call("models")
    assert status == 200 and data["models"]
    model = data["models"][0]
    status, note = call(
        "notes",
        dict(
            provider="ollama",
            model=model,
            text="SUMIF 依次接收条件区域、条件和求和区域。让两个区域的首尾行对齐，才能把类别对应到正确的金额。",
        ),
    )
    assert (
        status == 200
        and note["model"] == model
        and note["summary"]
        and note["practice"]
    ), note
    print("PASS local model", model)
