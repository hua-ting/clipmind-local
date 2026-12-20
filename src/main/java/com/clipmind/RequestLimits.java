package com.clipmind;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/** Single local application instance. Never use user-supplied forwarding headers as identities. */
@Component
final class RequestLimits {
    private enum Group {
        LOGIN(12), MODEL(40), SEARCH(90), WRITE(180), IMPORT(30), PART(1500);
        final int burst;
        Group(int burst){this.burst=burst;}
    }
    private record Key(Group group,String actor){}
    private static final class Bucket {
        private double available;
        private volatile long last;
        Bucket(int burst,long now){available=burst;last=now;}
        synchronized int take(int burst,long now){
            double perSecond=burst/60.0;
            available=Math.min(burst,available+Math.max(0,now-last)*perSecond/1e9);
            last=Math.max(last,now);
            if(available<1)return (int)Math.ceil((1-available)/perSecond);
            available--;
            return 0;
        }
    }
    private final Map<Key,Bucket> buckets=new ConcurrentHashMap<>();

    int retryAfter(HttpServletRequest request,String user) {
        String path=request.getServletPath();
        Group group;
        if(path.equals("/api/search"))group=Group.SEARCH;
        else if(Set.of("GET","HEAD","OPTIONS").contains(request.getMethod()))return 0;
        else if(path.equals("/api/community/session/login") || path.equals("/api/community/session/register"))group=Group.LOGIN;
        else if(path.equals("/api/community/analysis/generate")||path.equals("/api/community/assistant/ask")
                ||path.equals("/api/study/notes"))group=Group.MODEL;
        else if(path.equals("/api/media")||path.equals("/api/uploads"))group=Group.IMPORT;
        else if(path.startsWith("/api/uploads/"))group=Group.PART;
        else if(path.startsWith("/api/"))group=Group.WRITE;
        else return 0;
        String actor=user.isEmpty()||group==Group.LOGIN?"ip:"+request.getRemoteAddr():"user:"+user;
        var key=new Key(group,actor);
        long now=System.nanoTime();
        if(buckets.size()>=8192&&!buckets.containsKey(key))return 60;
        return buckets.computeIfAbsent(key,k->new Bucket(k.group().burst,now)).take(group.burst,now);
    }
    @Scheduled(fixedDelay=60000)
    void expire(){
        long cutoff=System.nanoTime()-120_000_000_000L;
        buckets.values().removeIf(bucket->bucket.last<cutoff);
    }
}
