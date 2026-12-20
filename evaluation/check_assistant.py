"""Repeatable local retrieval evaluation. No paid API or language model is used."""
import json
import secrets

import os
import shutil
import sys
from pathlib import Path

from tempfile import TemporaryDirectory
from check_community_db import ROOT, serve, start

CASES=[
    ("如何用 SUMIF 按类别汇总？","sheet/2"),
    ("使用九宫格如何安排拍摄主体？","photo/1"),
    ("怎么听懂咖啡店员的追问？","english/1"),
    ("剪辑时怎么用声音连接镜头？","cut/2"),
    ("一页幻灯片的标题怎么写成结论？","slides/0"),
    ("海报设计怎么分配三种颜色？","color/1"),
    ("如何做分块听写？","listen/1"),
    ("为什么先回忆再看答案？","recall/1"),
    ("斜侧脸人像优先对焦哪只眼睛？","portrait/1"),
    ("夜景中发白的招牌怎么调曝光？","nightshot/1"),
    ("全景分镜里应该放哪些道具？","sequence/0"),
    ("问路时怎样用英语确认在银行左转？","directions/2"),
    ("酒店预订如何报姓名？","hotel/0"),
    ("怎么用英文让对方回复会面时间？","mail/2"),
    ("怎么确认听到的是 fifteen 还是 fifty？","clarify/1"),
    ("任务表按日期排序怎么避免错位？","sort/2"),
    ("柱形图纵轴为什么从零开始？","chart/1"),
    ("会议行动项要列哪些要素？","minutes/1"),
    ("怎样给文件名添加版本号方便排序？","files/1"),
    ("只用一种字体怎么区分海报主次？","type/1"),
    ("网格排版如何计算等宽列宽？","grid/1"),
    ("缩小图标后雨丝连成一片怎么办？","icons/2"),
    ("画杯柄时怎么判断轮廓比例？","sketch/2"),
    ("为什么摘录证据时要留下页码？","read/1"),
    ("把分钟换算成小时应该除以多少？","errors/1"),
    ("专注练习中想切换任务怎么办？","focus/1"),
    ("抽屉最常用的袜子应该放哪里？","closet/1"),
    ("还在用的充电器什么时候勾选？","packing/2"),
    ("怎样倒推去读书会的离开时刻？","weekend/1"),
    ("如何用声音替换明信片上的形容词？","letters/1")
]


def events(raw):
    return [json.loads(line[5:]) for line in raw.splitlines() if line.startswith("data:")]


def check(folder):
    shutil.copytree(ROOT/"worker",folder/"worker",ignore=shutil.ignore_patterns("__pycache__"))
    env=dict(os.environ,CLIPMIND_STORE="files",CLIPMIND_COMMUNITY_STORE="files",CLIPMIND_QUEUE="local",
             CLIPMIND_MODELS=str(start.state/"models"),CLIPMIND_PYTHON=sys.executable)
    trial_password = secrets.token_urlsafe(24)
    with serve(folder,env) as api:
        api("session/register",dict(username="owner",password=trial_password))
        def ask(q,scope="all"):
            data=events(api("assistant/ask",dict(username="owner",question=q,scope=scope)))
            assert data[0]["type"]=="evidence" and data[-1]["type"]=="saved",data[-1]["type"]
            return data[0]["value"],data[-1]["value"]
        hits=top=0
        for q,target in CASES:
            result,turn=ask(q)
            assert result["semantic"],"No local vector model. Run with local/runtime Python after setup."
            links=[s["link"] for s in turn["sources"]]
            link="#course/"+target
            hits+=link in links[:3]
            top+=link in links[:1]
            print(target,links[:3],flush=True)
        print(f"MiniLM + BM25 development set: top1 {top}/{len(CASES)} top3 {hits}/{len(CASES)}",flush=True)
        assert hits >= 0.875 * len(CASES)
        api("assistant/card",dict(id=turn["id"]))
        api("hub/event",dict(type="review",day="2026-12-17",username="owner",key="qa/"+turn["id"],right=True))
        assert api("hub")["me"]["deck"]["qa/"+turn["id"]]["due"]>turn["at"]
        api("assistant/ask",dict(username="owner",question="视频",scope="media",provider="deepseek",confirmed=True),400)
        draft=dict(title="私密标记",summary="草稿",chapters=[dict(name="测试",note="zebracanvas")])
        form=dict(course="photo",username="owner",draft=draft,publish=False)
        pack=api("hub/save",form)
        assert not ask("zebracanvas","photo")[1]["sources"]
        api("hub/save",dict(form,**pack,revision=1,confirmed=True,publish=True,content=draft))
        assert ask("zebracanvas","photo")[1]["sources"][0]["link"].startswith("#pack/"+pack["id"])
        api("hub/withdraw",dict(username="owner",**pack))
        assert not ask("zebracanvas","photo")[1]["sources"]
        assert api("assistant/history")
        api("assistant/history",{},204,verb="DELETE")
        assert not api("assistant/history") and api("hub")["me"]["qaCards"]
        api("session/register",dict(username="reader",password=trial_password))
        assert not api("assistant/history") and not api("hub")["me"].get("qaCards")
        print("PASS private scope, publish/withdraw, SSE, history, cards and account isolation")


if __name__=="__main__":
    with TemporaryDirectory(dir=ROOT/"local") as tmp:
        check(Path(tmp))
