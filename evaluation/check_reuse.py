"""End-to-end analysis, SSE and consent checks with a deterministic loopback model."""
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import time
from check_community_db import ROOT, serve, free_port, database, start
from check_assistant import events


class Model(BaseHTTPRequestHandler):
    calls=0
    def log_message(self,*args):
        pass

    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(json.dumps({"models":[{"name":v,"size":2000000} for v in ("test-a","test-b")]}).encode())

    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        self.send_response(200)
        self.end_headers()
        if body.get("stream"):
            for i,s in enumerate(("答案"," [1]")):
                self.wfile.write((json.dumps({"message":{"content":s},"done":i==1})+"\n").encode())
                self.wfile.flush()
            return
        Model.calls+=1
        time.sleep(.45)
        content=dict(name="光影",note="公开笔记",faq="隐藏难点",card="光源在哪里",answer="左边",
                     quiz="如何补光",solution="反光板",exercise="拍一张照片")
        self.wfile.write(json.dumps({"message":{"content":json.dumps(content)},
                                     "prompt_eval_count":45,"eval_count":50}).encode())


def test(folder,env):
    form=dict(username="owner",course="photo",text="光影练习",provider="ollama",model="test-a")
    reg=dict(username="owner",password="one-test-password")
    reader=dict(reg,username="reader")
    lookup=dict(form,username="reader")
    with serve(folder,env) as api:
        api("session/register",reg)
        with ThreadPoolExecutor(max_workers=3) as pool:
            answers=list(pool.map(lambda _:api("analysis/generate",form),range(3)))
        assert Model.calls==1 and sum(r["origin"]=="merged" for r in answers)==2
        assert all("usage" not in r for r in answers if r["origin"]=="merged")
        first=answers[0]
        assert api("analysis/generate",form)["origin"]=="privateHits"
        assert api("analysis/generate",dict(form,model="test-b"))["origin"]=="generated"
        assert api("analysis/generate",dict(form,text="已修改的第二段"))["origin"]=="generated"
        assert Model.calls==3
        stats=api("analysis/stats")
        assert stats["models"]["ollama/test-a"]["input"]==90 and stats["merged"]==2
        api("session/register",reader)
        api("analysis/reuse",lookup,404)
        api("session/login",reg)
        chapter=dict(first["chapter"],analysisId=first["analysisId"])
        draft=dict(title="课程",summary="光线",chapters=[chapter])
        form2=dict(username="owner",course="photo",draft=draft,confirmed=True,publish=True,
                   selection=dict(skip=[],hidden=["faq"]))
        pack=api("hub/save",form2)
        api("session/login",reader)
        api("analysis/reuse",lookup,404)
        api("session/login",reg)
        api("hub/save",dict(form2,**pack,revision=1,allowReuse=True))
    with serve(folder,env) as api:
        api("session/login",reader)
        result=api("analysis/reuse",lookup)
        scan=dict(username="reader",course="photo",parts=[form["text"],form["text"],"新材料"])
        assert api("analysis/matches",scan)==["shared","duplicate","new"]
        assert api("analysis/stats")["publicHits"]==1
        assert result["origin"]=="publicHits" and result["credit"]["owner"]=="owner"
        assert result["credit"]["version"]==2 and result["chapter"]["faq"]==""
        assert not any(x in str(result) for x in ("fingerprint","隐藏难点"))
        shared=api("hub")["packs"][0]
        assert shared["reuseCount"]==1 and "analysisId" not in str(shared)
        copied=dict(result["chapter"],analysisId=result["analysisId"])
        api("hub/save",dict(form2,username="reader",draft=dict(draft,chapters=[copied])))
        assert api("hub")["packs"][1]["content"]["chapters"][0]["credit"]["owner"]=="owner"
        api("session/login",reg)
        assert api("analysis/generate",form)["origin"]=="privateHits"
        totals=api("admin")["data"]
        assert totals["stats"]["publicHits"]==1 and totals["stats"]["generated"]==3
        avoided=totals["models"]["ollama/test-a"]
        assert (avoided["estimatedCalls"],avoided["saved_input"],avoided["saved_output"])==(2,90,100)
        print("PASS controlled model, 3 parallel requests -> 1 call, avoided estimates 90 input and 100 output tokens")
        assert totals["models"]["ollama/test-a"]["input"]==90 and totals["stats"]["merged"]==2
        api("hub/withdraw",dict(username="owner",**pack))
        api("session/login",reader)
        api("analysis/reuse",lookup,404)
        assert api("analysis/matches",scan)==["new","duplicate","new"]
        assert Model.calls==3
        answer=events(api("assistant/ask",dict(username="reader",question="SUMIF",scope="all",provider="ollama",model="test-a")))
        assert answer[-1]["value"]["answer"]=="答案 [1]" and sum(e["type"]=="token" for e in answer)==2
        api("assistant/card",dict(id=answer[-1]["value"]["id"]))
    with serve(folder,env) as api:
        api("session/login",reader)
        assert api("hub")["me"]["qaCards"] and api("assistant/history")
        assert api("analysis/stats")["publicHits"]==1
        print("PASS 3 simultaneous requests / 1 model call, private hits, content and model change, consent, attribution, hidden FAQ, withdrawal, restart, counts and streaming")


if __name__=="__main__":
    with ThreadingHTTPServer(("127.0.0.1",0),Model) as mock, TemporaryDirectory(dir=ROOT/"local") as folder:
        Thread(target=mock.serve_forever,daemon=True).start()
        env={k:v for k,v in os.environ.items() if not k.startswith(("CLIPMIND_","PG"))}
        env.update(CLIPMIND_PG_PORT=str(free_port()), CLIPMIND_QUEUE="local",
                   CLIPMIND_STORE="postgres",CLIPMIND_OLLAMA_PORT=str(mock.server_port))
        stop=database(Path(folder),env,runtime=start.env)
        try:
            test(Path(folder),env)
        finally:
            stop()
            mock.shutdown()
