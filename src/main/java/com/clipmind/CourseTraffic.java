package com.clipmind;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import redis.clients.jedis.Jedis;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.LongAdder;
import java.util.function.Supplier;

/** Only public, anonymous built-in course views may enter this cache. */
@Component
final class CourseTraffic {
    private final ObjectMapper json;
    private final boolean enabled;
    private final String host=System.getenv("CLIPMIND_REDIS_HOST");
    private final Map<String,Slot> slots=new ConcurrentHashMap<>();
    private final Map<String,LongAdder> readers=new ConcurrentHashMap<>();
    private final LongAdder local=new LongAdder(), redis=new LongAdder(), misses=new LongAdder(), errors=new LongAdder();
    private final LongAdder redisGets=new LongAdder();
    private final LongAdder readNanos=new LongAdder();
    private volatile Map<String,Long> counts=Map.of();
    private record Entry(byte[] bytes,long until) {}
    private static final class Slot {
        // Replacing the slot fences off delayed fills, including across process restarts.
        final String key="clipmind:public-notes:v1:"+UUID.randomUUID();
        volatile Entry entry;
    }

    CourseTraffic(ObjectMapper json,@Value("${clipmind.notes-cache:true}") boolean enabled) {
        this.json=json;
        this.enabled=enabled;
    }

    void record(String course) {
        if(Community.isBuiltInCourse(course)) readers.computeIfAbsent(course,k->new LongAdder()).increment();
    }
    @Scheduled(fixedDelay=2000)
    void aggregate() {
        var snapshot=new HashMap<String,Long>();
        readers.forEach((id,n)->snapshot.put(id,n.sum()));
        counts=Map.copyOf(snapshot);
    }
    Map<String,Long> popular(){return counts;}
    Map<String,Long> metrics(){
        return Map.of("memory",local.sum(),"redis",redis.sum(),"misses",misses.sum(),"redisErrors",errors.sum(),
            "redisGets",redisGets.sum(),"readNanos",readNanos.sum());
    }
    void invalidate(String course){ slots.remove(course); }

    byte[] read(String course,Supplier<?> snapshot) throws IOException {
        long start=System.nanoTime();
        try {return resolve(course,snapshot);}
        finally {readNanos.add(System.nanoTime()-start);}
    }
    private byte[] resolve(String course,Supplier<?> snapshot) throws IOException {
        if(!enabled) {
            misses.increment();
            return json.writeValueAsBytes(snapshot.get());
        }
        Slot slot=slots.computeIfAbsent(course,k->new Slot());
        Entry found=slot.entry;
        if(found!=null && System.nanoTime()<found.until()) {local.increment();return found.bytes();}
        synchronized(slot){
            found=slot.entry;
            if(found!=null && System.nanoTime()<found.until()) {local.increment();return found.bytes();}
            if(host!=null) redisGets.increment();
            String value=host==null?null:exchange(slot.key,null);
            byte[] bytes;
            if(value==null) {
                misses.increment();
                bytes=json.writeValueAsBytes(snapshot.get());
                if(host!=null && bytes.length<=2_000_000)
                    exchange(slot.key,new String(bytes,StandardCharsets.UTF_8));
            } else {
                redis.increment();
                bytes=value.getBytes(StandardCharsets.UTF_8);
            }
            if(bytes.length<=2_000_000)slot.entry=new Entry(bytes,System.nanoTime()+2_000_000_000L);
            return bytes;
        }
    }

    private String exchange(String key,String value) {
        try(var j=new Jedis(host,Integer.parseInt(System.getenv().getOrDefault("CLIPMIND_REDIS_PORT","18751")),200)){
            String pass=System.getenv("CLIPMIND_REDIS_PASSWORD");
            if(pass!=null)j.auth(pass);
            return value==null?j.get(key):j.setex(key,60,value);
        } catch(RuntimeException e) {
            errors.increment();
            return null;
        }
    }
}
