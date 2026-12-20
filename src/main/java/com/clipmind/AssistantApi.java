package com.clipmind;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/community/assistant")
final class AssistantApi {
    private final LearningHub hub;
    private final KnowledgeSearch search;
    private final RequestMetrics metrics;
    @org.springframework.beans.factory.annotation.Autowired private Governance governance;
    int inFlight(){return running.size();}
    private final AnswerModel model;
    private final ObjectMapper json;
    private final Set<String> running=ConcurrentHashMap.newKeySet();
    AssistantApi(LearningHub hub,KnowledgeSearch search,AnswerModel model,ObjectMapper json,RequestMetrics metrics) {
        this.metrics=metrics;
        this.hub=hub;this.search=search;this.model=model;this.json=json;
    }

    @GetMapping("/history")
    JsonNode history(HttpServletRequest request) {
        return hub.privateData(CommunityAccounts.username(request),"chats");
    }

    @DeleteMapping("/history")
    ResponseEntity<?> clear(HttpServletRequest request) throws IOException {
        String name=CommunityAccounts.username(request);
        if(!running.add(name))return Community.error(409,"请等待本次回答完成。");
        try {hub.updatePrivate(name,"chats",ObjectNode::removeAll);}
        finally {running.remove(name);}
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/card")
    ResponseEntity<?> card(@RequestBody JsonNode data,HttpServletRequest request) throws IOException {
        String user=CommunityAccounts.username(request);
        String id=data.path("id").asText();
        var turn=hub.privateData(user,"chats").path(id);
        if(!turn.path("sources").isArray()||turn.path("sources").isEmpty())return Community.error(400,"没有可保存的问答。");
        hub.updatePrivate(user,"qaCards",cards->{
            if(cards.size()>=200 && !cards.has(id))throw new IllegalArgumentException();
            cards.set(id,turn);
        });
        return ResponseEntity.ok(Map.of("id",id));
    }

    @PostMapping("/ask")
    ResponseEntity<?> ask(@RequestBody JsonNode data,HttpServletRequest request,
                          @RequestHeader(value="X-Study-Key",defaultValue="") String key) {
        String user=CommunityAccounts.username(request);
        String question=data.path("question").asText("").strip(),scope=data.path("scope").asText("all");
        String provider=data.path("provider").asText("extract"),name=data.path("model").asText("");
        if(!user.equals(data.path("username").asText()))return Community.error(409,"登录账号已变化，请刷新。");
        if(question.isBlank() || question.length()>260 || !scope.matches("[a-z0-9-]{1,60}") ||
            !Set.of("extract","ollama","deepseek").contains(provider))
            return Community.error(400,"请输入 1 至 260 字的问题。");
        if(governance!=null && governance.flag("pause",provider))return Community.error(403,"该模型服务已暂停，可使用原文检索。");
        if(provider.equals("deepseek")) {
            if(scope.equals("media") || !data.path("confirmed").asBoolean() || !key.matches("[!-~]{8,256}") ||
                !Set.of("deepseek-flash","deepseek-v4-pro").contains(name))
                return Community.error(400,"请核对云端授权。个人录屏仅可在本地使用。");
        } else if(!key.isEmpty())return Community.error(400,"本地模式不需要密钥。");
        if(!running.add(user))return Community.error(409,"上一个问题还在处理中。");
        var stream=new SseEmitter(190000L);
        String trace=(String)request.getAttribute(RequestMetrics.TRACE);
        long started=System.nanoTime();
        Thread.startVirtualThread(()->{
            String stage="context";
            try {
                String previous="";
                if(data.path("follow").asBoolean()) {
                    var past=hub.privateData(user,"chats");
                    var recent=new ArrayList<JsonNode>();
                    past.forEach(t->{if(t.path("scope").asText().equals(scope))recent.add(t);});
                    recent.sort(Comparator.comparingLong(t->t.path("at").asLong()));
                    if(!recent.isEmpty())previous=recent.getLast().path("question").asText();
                }
                String query=(question+" "+previous).strip();
                stage="retrieval";
                long lookup=System.nanoTime();
                var result=search.find(query.substring(0,Math.min(query.length(),300)),scope);
                metrics.retrieved(System.nanoTime()-lookup,result.sources().isEmpty());
                stage="stream";
                send(stream,"evidence",result);
                var text=new StringBuilder();
                AnswerModel.Sink write=token->{text.append(token);send(stream,"token",token);};
                if(result.sources().isEmpty())write.accept("没有找到足够证据。请换个关键词，或选择更合适的资料范围。");
                else if(provider.equals("extract")) {
                    for(int i=0;i<Math.min(result.sources().size(),2);i++)
                        write.accept("["+(i+1)+"] "+result.sources().get(i).text()+"\n\n");
                } else model.stream(provider,name,key,question,previous,result.sources(),write);
                if(text.toString().isBlank())throw new IOException();
                String id=UUID.randomUUID().toString();
                var entry=json.createObjectNode().put("id",id).put("scope",scope).put("question",question)
                    .put("answer",text.toString()).put("at",System.currentTimeMillis())
                    .put("provider",provider).put("model",name);
                entry.set("sources",json.valueToTree(result.sources()));
                stage="history";
                hub.updatePrivate(user,"chats",chats->{
                    chats.set(id,entry);
                    while(chats.size()>20) {
                        String oldest=null;
                        for(var it=chats.fieldNames();it.hasNext();) {
                            String k=it.next();
                            if(oldest==null||chats.path(k).path("at").asLong()<chats.path(oldest).path("at").asLong())oldest=k;
                        }
                        chats.remove(oldest);
                    }
                });
                stage="delivery";
                send(stream,"saved",entry);
                stage=null;
            } catch(Exception e) {
                try {send(stream,"problem","检索或生成未完成，请检查本地服务，或改用原文模式。");}
                catch(IOException | IllegalStateException ignored) {}
            } finally {
                metrics.answered(trace,System.nanoTime()-started,stage);
                running.remove(user);
                stream.complete();
            }
        });
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).contentType(MediaType.TEXT_EVENT_STREAM).body(stream);
    }

    private void send(SseEmitter emitter,String type,Object data) throws IOException {
        emitter.send(SseEmitter.event().data(Map.of("type",type,"value",data),MediaType.APPLICATION_JSON));
    }
}
