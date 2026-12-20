package com.clipmind;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;

/** Aggregate only. Dates are server days at UTC+8, independent of client clocks. */
final class LearningMetrics {
    private LearningMetrics() {}
    static long day(long ts) { return Math.floorDiv(ts + 8*3600000L, 86400000L); }

    static void record(ObjectNode signals, long now) {
        if (!signals.has("first")) signals.put("first",now);
        long delta=day(now)-day(signals.path("first").asLong());
        if (delta==1 || delta==7) signals.put("back"+delta,true);
    }

    static void signal(ObjectNode signals, JsonNode body, long now) {
        String key=body.path("key").asText("");
        String[] parts=key.split("/",-1);
        if(parts.length!=2 || !Community.isBuiltInCourse(parts[0]) || !parts[1].matches("[0-2]"))
            throw new IllegalArgumentException("请选择有效小节。");
        if(body.path("exercise").asBoolean()) {
            if(!Set.of("photo","sheet","english").contains(parts[0]) || !body.path("passed").isBoolean())
                throw new IllegalArgumentException("请选择互动练习。");
            ObjectNode results=signals.has("exercises")?(ObjectNode)signals.get("exercises"):signals.putObject("exercises");
            results.put(key,body.path("passed").asBoolean() || results.path(key).asBoolean());
        }
        record(signals,now);
    }

    static Map<String,Object> aggregate(Map<String,CommunityAccounts.Enrollment> signups,JsonNode people,
                                        long now,long run,long stopped) {
        int registered=0, started=0, studyDays=0;
        int[] eligible=new int[2], back=new int[2];
        Map<String,int[]> groups=new TreeMap<>(), practice=new TreeMap<>();
        for(String label:List.of("A","B")) groups.put(label,new int[2]);
        List<Long> waits=new ArrayList<>();
        for(var entry:signups.entrySet()) {
            var enrollment=entry.getValue();
            var person=people.path(entry.getKey());
            var signals=person.path("learningSignals");
            long created=enrollment.created(),first=signals.path("first").asLong();
            for(JsonNode d:person.path("days"))
                if(d.path("seconds").asInt()>0 || d.path("reviews").asInt()>0 ||
                    d.path("quizzes").asInt()>0 || !d.path("lessons").isEmpty())studyDays++;
            signals.path("exercises").fields().forEachRemaining(e->{
                int[] n=practice.computeIfAbsent(e.getKey(),k->new int[2]);
                n[0]++;
                if(e.getValue().asBoolean())n[1]++;
            });
            if(created<=0 || created>now)continue;
            registered++;
            boolean opened=first>=created && first<=now;
            if(run>0 && enrollment.run()==run && groups.containsKey(enrollment.group())){
                var counts=groups.get(enrollment.group());
                counts[0]++;
                if(opened && (stopped==0 || first<=stopped))counts[1]++;
            }
            if(!opened)continue;
            started++;
            waits.add(first-created);
            for(int i=0;i<2;i++) {
                int gap=i==0?1:7;
                // The observation day must be complete. Today's return is still pending.
                if(day(now)-day(first)<=gap)continue;
                eligible[i]++;
                if(signals.path("back"+gap).asBoolean())back[i]++;
            }
        }
        Collections.sort(waits);
        long median=waits.isEmpty()?-1:(waits.get((started-1)/2)+waits.get(started/2))/2;
        return Map.of("registered",registered,"started",started,"medianMs",median,"studyDays",studyDays,
            "eligible",eligible,"back",back,"groups",groups,"practice",practice,"run",run,"stopped",stopped);
    }
}
