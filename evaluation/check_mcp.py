"""Integration checks against the three bundled recordings after indexing."""

import asyncio
import base64
from pathlib import Path
import sys
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def test(client):
    await client.initialize()
    tools = (await client.list_tools()).tools
    assert {t.name for t in tools} == {
        "compare_frames",
        "list_recordings",
        "search_recordings",
        "read_context",
        "read_frame",
    }
    assert all(t.annotations.readOnlyHint for t in tools)

    async def call(tool, **args):
        result = await client.call_tool(tool, args)
        assert not result.isError, result.content
        return result.structuredContent

    assert (await call("list_recordings", limit=1))["total"] >= 3
    q = await call("search_recordings", query="如何避免重复扣款")
    best = q["matches"][0]
    context = await call(
        "read_context", media_id=best["media_id"], second=best["second"]
    )
    assert "唯一约束" in "".join(s["text"] for s in context["subtitles"])
    assert "?media=" in context["replay"]
    print("PASS discovery, library, speech context and replay")
    hits = (await call("search_recordings", query="cache.put", source="screen"))[
        "matches"
    ]
    code = next(h for h in hits if h["second"] == 29)
    key = code["media_id"]
    context = await call("read_context", media_id=key, second=29, radius=16)
    assert {29, 43} <= {
        f["frame_second"] for f in context["frames"] if "cache.put" in f["ocr"]
    }
    change = await call("compare_frames", media_id=key, before=29, after=43)
    assert "+if (p != null) cache.put" in change["visible_text_diff"]
    assert change["before"]["replay"] != change["after"]["replay"]
    image = await client.call_tool("read_frame", dict(media_id=key, frame_second=29))
    assert image.content[0].type == "image" and base64.b64decode(
        image.content[0].data
    ).startswith(b"\xff\xd8")
    print("PASS OCR, two code revisions and JPEG")
    assert (await call("search_recordings", query="法国首都是什么"))[
        "status"
    ] == "insufficient_evidence"
    for tool, args in [
        ("read_context", dict(media_id=key, second=-1)),
        ("read_frame", dict(media_id=key, frame_second=1)),
        ("search_recordings", dict(query=" ", limit=11)),
        ("read_context", dict(media_id="unknown", second=0)),
    ]:
        assert (await client.call_tool(tool, args)).isError
    print("PASS unrelated question and invalid parameters")


async def main():
    server = Path(__file__).resolve().parents[1] / "agent" / "server.py"
    params = StdioServerParameters(
        command=sys.executable, args=["-X", "utf8", str(server)]
    )
    async with stdio_client(params) as streams:
        async with ClientSession(*streams) as client:
            await test(client)


if __name__ == "__main__":
    asyncio.run(main())
