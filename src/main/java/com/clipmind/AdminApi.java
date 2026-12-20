package com.clipmind;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.*;

@RestController
@RequestMapping("/api/community/admin")
final class AdminApi {
    private final Governance policy;
    private final CommunityAccounts accounts;
    private final Community community;
    private final CourseTraffic traffic;
    private final Recommendations catalog;
    private final LearningHub hub;
    private final AccountProgress progress;
    private final AnalysisApi analysis;
    private final AssistantApi assistant;
    private final RequestMetrics metrics;

    AdminApi(Governance policy,CommunityAccounts accounts,Community community,CourseTraffic traffic,
             Recommendations catalog,LearningHub hub,AccountProgress progress,AnalysisApi analysis,AssistantApi assistant,RequestMetrics metrics){
        this.metrics=metrics;
        this.policy=policy;
        this.accounts=accounts;
        this.community=community;
        this.traffic=traffic;
        this.catalog=catalog;
        this.hub=hub;
        this.progress=progress;
        this.analysis=analysis;
        this.assistant=assistant;
    }

    @GetMapping
    ResponseEntity<?> read(HttpServletRequest request) {
        String actor=CommunityAccounts.username(request);
        if(!policy.moderator(actor))return Community.error(403,"需要审核权限。");
        boolean owner=policy.owner(actor);
        ObjectNode data=hub.analytics().put("owner",owner).put("actor",actor)
            .put("active",analysis.inFlight()).put("asking",assistant.inFlight());
        var users=accounts.names();
        data.put("count",users.size());
        if(owner) {
            var runtime=data.putObject("runtime");
            metrics.snapshot().forEach((k,v)->runtime.put(k,v.longValue()));
            traffic.metrics().forEach((k,v)->runtime.put(k,v.longValue()));
            var people=data.putArray("users");
            for(var name:users)people.addObject().put("name",name).put("owner",policy.owner(name));
        }
        var settings=(ObjectNode)policy.settings();
        if(owner)data.set("insights",hub.insights(accounts.enrollments(),settings));
        if(!owner){
            settings.retain("note","source","feature");
            data.remove(List.of("moderation","models"));
        }
        data.set("settings",settings);
        var notes=data.putArray("notes");
        for(var n:community.reviewable())
            notes.addObject().put("id",n.id()).put("course",n.course()).put("title",n.summary()).put("author",n.author());
        var sources=data.putArray("sources");
        for(var e:catalog.reviewable())
            sources.addObject().put("id",e.id()).put("title",e.title()).put("author",e.contributor())
                .put("reason",e.reason()).put("url",e.url());
        return ResponseEntity.ok().header("Cache-Control","no-store").body(Map.of("data",data,"courses",progress.participation()));
    }

    private static boolean rate(JsonNode n){
        return n.isNumber() && n.doubleValue()>=0 && n.doubleValue()<=1_000_000;
    }

    @PostMapping(headers="X-ClipMind=local")
    synchronized ResponseEntity<?> change(@RequestBody JsonNode body,HttpServletRequest request) throws IOException {
        String actor=CommunityAccounts.username(request);
        String type=body.path("type").asText(""), id=body.path("id").asText("");
        if(!actor.equals(body.path("username").asText("")))return Community.error(409,"账号已变化，请刷新。");
        if(!policy.moderator(actor) || (!policy.owner(actor) && !Set.of("source","note").contains(type)))
            return Community.error(403,"仅管理员可以更改此项。");
        JsonNode value=body.path("value");
        if(type.equals("price")){
            if(!Set.of("deepseek/deepseek-flash","deepseek/deepseek-v4-pro").contains(id)
                || !value.isObject() || value.size()!=3 || !rate(value.path("input"))
                || !rate(value.path("cached")) || !rate(value.path("output")))
                return Community.error(400,"请检查模型与每百万 token 单价。");
        } else if(!value.isBoolean())return Community.error(400,"请指定开关状态。");
        String course="";
        switch(type) {
            case "disable","role" -> {
                if(policy.owner(id)||!accounts.names().contains(id))return Community.error(400,"不可修改该账号。");
            }
            case "feature" -> {
                if(!Community.isBuiltInCourse(id))return Community.error(400,"未知课程。");
            }
            case "note" -> {
                var note=community.reviewable().stream().filter(n->n.id().equals(id)).findFirst();
                if(note.isEmpty())return Community.error(404,"笔记已撤回，请刷新。");
                course=note.get().course();
            }
            case "source" -> {
                if(catalog.reviewable().stream().noneMatch(e->e.id().equals(id)))
                    return Community.error(404,"课程已撤回，请刷新。");
            }
            case "pause" -> {
                if(!Set.of("ollama","deepseek").contains(id))return Community.error(400,"未知模型服务。");
            }
            case "experiment" -> {
                if(!"discovery".equals(id))return Community.error(400,"未知实验。");
            }
            case "price" -> { }
            default -> {return Community.error(400,"未知管理操作。");}
        }
        policy.change(actor,type,id,value);
        if(!course.isEmpty())traffic.invalidate(course);
        return ResponseEntity.noContent().build();
    }
}
