package com.clipmind;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;

@RestController
@RequestMapping("/api/community/analysis")
final class AnalysisApi {
    private final LearningHub hub;
    private final Study study;
    private final Recommendations catalog;
    private final ObjectMapper json;
    int inFlight(){return active.size();}
    private final ConcurrentMap<Job,CompletableFuture<ResponseEntity<?>>> active=new ConcurrentHashMap<>();
    private record Job(String user,String course,String fingerprint,String provider,String model) {}

    AnalysisApi(LearningHub hub,Study study,Recommendations catalog,ObjectMapper json) {
        this.hub=hub;
        this.study=study;
        this.catalog=catalog;
        this.json=json;
    }

    private String source(String id) {
        if(Community.isBuiltInCourse(id))return "course/"+id;
        if(id.startsWith("external-")) {
            var entry=catalog.publicEntry(id.substring(9));
            if(entry!=null)return CourseIdentity.canonical(entry.url());
        }
        return null;
    }

    /** Preview matches without consuming credit, incrementing counters or returning source text. */
    @PostMapping("/matches")
    ResponseEntity<?> matches(@RequestBody JsonNode body,HttpServletRequest request) {
        String user=CommunityAccounts.username(request);
        if(user.isBlank() || !user.equals(body.path("username").asText()))
            return Community.error(409,"账号已变化，请重新登录。");
        String course=body.path("course").asText("");
        String origin=source(course);
        JsonNode parts=body.path("parts");
        if(origin==null || !parts.isArray() || parts.isEmpty() || parts.size()>30)
            return Community.error(400,"请关联课程并选择 1 至 30 段文字。");
        var available=new HashMap<String,String>();
        synchronized(hub){
            for(var pack:hub.publicPacks().values())
                for(var entry:pack.path("reusable"))
                    if(course.equals(entry.path("course").asText()))
                        available.put(entry.path("fingerprint").asText(),"shared");
            for(var entry:hub.privateData(user,"analysisCache"))
                if(!entry.has("credit") && course.equals(entry.path("course").asText()))
                    available.put(entry.path("fingerprint").asText(),"own");
        }
        var rows=json.createArrayNode();
        var seen=new HashSet<String>();
        for(JsonNode part:parts){
            String text=part.asText("").strip();
            if(!part.isTextual()||text.isBlank()||text.length()>2200)return Community.error(400,"文字长度应为 1 至 2200 字。");
            String key=CourseIdentity.fingerprint(origin,text,"");
            rows.add(!seen.add(key)?"duplicate":available.getOrDefault(key,"new"));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(rows);
    }

    @GetMapping("/stats")
    Object stats(HttpServletRequest request) {
        String user=CommunityAccounts.username(request);
        return hub.privateData(user,"analysisStats");
    }

    @PostMapping("/{mode:reuse|generate}")
    ResponseEntity<?> run(@PathVariable String mode,@RequestBody JsonNode body,HttpServletRequest request,
                        @RequestHeader(value="X-Study-Key",defaultValue="") String key)
                        throws IOException,InterruptedException {
        String user=CommunityAccounts.username(request);
        if(user.isBlank())return Community.error(401,"请先登录。");
        if(!user.equals(body.path("username").asText()))return Community.error(409,"账号已更换，请刷新。");
        String course=body.path("course").asText("");
        String origin=source(course);
        String text=body.path("text").asText("").strip();
        String image=body.path("image").asText("");
        String provider=body.path("provider").asText(""), model=body.path("model").asText("").strip();
        boolean reuse=mode.equals("reuse");
        if(origin==null||text.isEmpty()||text.length()>2200||image.length()>3_000_000 || provider.length()>20 || model.length()>150)
            return Community.error(400,"请关联有效课程并核对选文。");
        if(reuse&&!key.isEmpty())return Community.error(400,"复用不需要密钥。");
        if(!reuse && (!Set.of("ollama","deepseek").contains(provider)||model.isBlank()||model.length()>150))
            return Community.error(400,"请先选择模型。");
        if(!reuse && (provider.equals("deepseek")?
            !image.isEmpty() || !body.path("confirmed").asBoolean() || !key.matches("[!-~]{8,256}")
            || !Set.of("deepseek-flash","deepseek-v4-pro").contains(model):!key.isEmpty()))
            return Community.error(400,"请核对发送范围和密钥，画面仅限本机。");
        String fp=CourseIdentity.fingerprint(origin,text,image);
        var job=new Job(user,course,fp,provider,model);
        if(reuse) {
            var cached=lookup(job,true);
            return cached!=null?cached:Community.error(404,"还没有完全匹配的章节。可以直接使用选文，或选择模型生成。");
        }

        var mine=new CompletableFuture<ResponseEntity<?>>();
        var existing=active.putIfAbsent(job,mine);
        if(existing!=null) {
            try {
                var answer=existing.get(140,TimeUnit.SECONDS);
                if(!answer.getStatusCode().is2xxSuccessful())return answer;
                var value=((ObjectNode)answer.getBody()).deepCopy();
                record(user,"merged",value.remove("usage"),provider,model);
                return ResponseEntity.ok(value.put("origin","merged"));
            } catch(ExecutionException|TimeoutException ex) {
                return Community.error(503,"合并的生成任务未完成，请稍后重试。");
            }
        }
        try {
            var answer=generate(job,body,key);
            if(!answer.getStatusCode().is2xxSuccessful())record(user,"failed",null,provider,model);
            mine.complete(answer);
            return answer;
        } catch(IOException|InterruptedException|RuntimeException ex) {
            mine.completeExceptionally(ex);
            throw ex;
        } finally {active.remove(job,mine);}
    }

    private ResponseEntity<?> generate(Job job,JsonNode body,String key) throws IOException,InterruptedException {
        var cached=lookup(job,false);
        if(cached!=null)return cached;
        ObjectNode input=body.deepCopy();
        input.put("pack",true).put("model",job.model);
        var result=study.notes(input,key);
        if(!result.getStatusCode().is2xxSuccessful())return result;
        ObjectNode chapter=((ObjectNode)result.getBody()).deepCopy();
        JsonNode usage=chapter.remove("usage");
        ObjectNode receipt=metadata(job).set("chapter",chapter);
        return persist(job.user,receipt,null,"generated",usage);
    }

    private ObjectNode metadata(Job job) {
        return json.createObjectNode().put("fingerprint",job.fingerprint).put("course",job.course)
            .put("recipe",CourseIdentity.RECIPE).put("provider",job.provider).put("model",job.model)
            .put("at",System.currentTimeMillis());
    }

    private boolean matches(Job job,JsonNode record,boolean any) {
        return job.fingerprint.equals(record.path("fingerprint").asText())
            && job.course.equals(record.path("course").asText())
            && (any || job.provider.equals(record.path("provider").asText())
                && job.model.equals(record.path("model").asText()));
    }

    private ResponseEntity<?> lookup(Job job,boolean any) throws IOException {
        synchronized(hub) {
            var entries=hub.privateData(job.user,"analysisCache").fields();
            while(entries.hasNext()) {
                var e=entries.next();
                JsonNode entry=e.getValue();
                if(entry.has("credit")||!matches(job,entry,any))continue;
                record(job.user,"privateHits",null,job.provider,job.model);
                return reply(entry,e.getKey(),"privateHits",null);
            }
            for(var published:hub.publicPacks().entrySet()) {
                var pack=published.getValue();
                int version=pack.path("versions").size();
                for(var receipt:pack.path("reusable")) {
                    if(!matches(job,receipt,any))continue;
                    int part=receipt.path("index").asInt();
                    var chapter=pack.path("versions").get(version-1).path("chapters").get(part);
                    if(chapter==null)continue;
                    ObjectNode entry=receipt.deepCopy();
                    entry.put("at",System.currentTimeMillis()).set("chapter",chapter);
                    entry.putObject("credit").put("owner",pack.path("owner").asText())
                        .put("id",published.getKey()).put("version",version);
                    return persist(job.user,entry,published.getKey(),"publicHits",null);
                }
            }
            return null;
        }
    }

    private ResponseEntity<?> persist(String user,ObjectNode entry,String source,String origin,JsonNode usage) throws IOException {
        String id=UUID.randomUUID().toString();
        hub.updatePrivate(user,"analysisCache",source,cache->{
            if(cache.size()>=150) {
                String first=null;
                for(var it=cache.fieldNames();it.hasNext();) {
                    String k=it.next();
                    if(first==null||cache.get(k).path("at").asLong()<cache.get(first).path("at").asLong())first=k;
                }
                cache.remove(first);
            }
            cache.set(id,entry);
        }, stats -> updateStats(stats,origin,usage,entry.path("provider").asText(),entry.path("model").asText()));
        return reply(entry,id,origin,usage);
    }

    private ResponseEntity<?> reply(JsonNode entry,String id,String origin,JsonNode usage) {
        var reply=json.createObjectNode().put("analysisId",id).put("origin",origin);
        for(String field:List.of("provider","model","recipe","chapter","credit"))if(entry.has(field))reply.set(field,entry.get(field));
        if(usage!=null)reply.set("usage",usage);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(reply);
    }

    private static void increment(ObjectNode obj,String field,long amount) {
        obj.put(field,obj.path(field).asLong()+Math.max(0,amount));
    }

    private void record(String user,String type,JsonNode usage,String provider,String model) throws IOException {
        hub.updatePrivate(user,"analysisStats",stats->updateStats(stats,type,usage,provider,model));
    }

    private void updateStats(ObjectNode stats,String type,JsonNode usage,String provider,String model) {
            increment(stats,type,1);
            boolean avoided=type.equals("merged") && usage!=null;
            if(!type.equals("generated") && !avoided)return;
            String key=provider+"/"+model;
            ObjectNode models=stats.has("models")?(ObjectNode)stats.get("models"):stats.putObject("models");
            ObjectNode row=models.has(key)?(ObjectNode)models.get(key):models.putObject(key);
            if(avoided) {
                // A counterfactual, separate from billed usage, only for a measured leader.
                increment(row,"estimatedCalls",1);
                for(String k:List.of("input","output","cached"))increment(row,"saved_"+k,usage.path(k).asLong());
                return;
            }
            increment(row,"calls",1);
            if(usage==null)increment(row,"unknown",1);
            else for(String k:List.of("input","output","cached"))increment(row,k,usage.path(k).asLong());
    }
}
