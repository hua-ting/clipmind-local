package com.clipmind;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Public references are derived from verified private receipts, never from client-supplied hashes. */
final class AnalysisSharing {
    private AnalysisSharing() {}
    static void bind(JsonNode cache,ObjectNode pack,JsonNode raw,ObjectNode draft) {
        var previous=pack.path("receipts");
        var receipts=pack.putObject("receipts");
        for(int i=0;i<draft.path("chapters").size();i++) {
            String id=raw.at("/chapters/"+i+"/analysisId").asText("");
            if(id.isEmpty())continue;
            var record=cache.has(id)?cache.get(id):previous.path(id);
            if(!record.isObject()||!record.path("course").equals(pack.path("course")))
                throw new IllegalArgumentException("分析记录过期或所属课程不同，请重新选择原课程和材料。");
            ObjectNode meta=record.deepCopy();
            meta.remove("chapter");
            receipts.set(id,meta);
            ObjectNode target=(ObjectNode)draft.path("chapters").get(i);
            target.put("analysisId",id);
            if(meta.has("credit"))target.set("credit",meta.get("credit"));
            draft.put("ai",true);
        }
    }

    static void publish(ObjectNode p,JsonNode draft,ObjectNode live,boolean optedIn) {
        var refs=p.putArray("reusable");
        if(!p.has("selection"))return;
        Set<Integer> skip=new HashSet<>();
        p.at("/selection/skip").forEach(n->skip.add(n.asInt()));
        int j=0;
        for(int i=0;i<draft.path("chapters").size();i++) {
            if(skip.contains(i))continue;
            var meta=p.path("receipts").path(draft.at("/chapters/"+i+"/analysisId").asText(""));
            var chapter=(ObjectNode)live.path("chapters").get(j);
            if(meta.has("recipe"))chapter.put("recipe",meta.path("recipe").asText())
                .put("provider",meta.path("provider").asText()).put("model",meta.path("model").asText());
            if(meta.has("credit"))chapter.set("credit",meta.get("credit"));
            else if(optedIn && meta.has("fingerprint")) {
                ObjectNode ref=meta.deepCopy();
                refs.add(ref.put("index",j));
            }
            j++;
        }
    }
}
