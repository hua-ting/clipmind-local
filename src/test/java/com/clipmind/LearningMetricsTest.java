package com.clipmind;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Map;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class LearningMetricsTest {
    private static final long DAY=86400000L;
    private final ObjectMapper json=new ObjectMapper();

    @Test void eligibilityAndIncompleteWindows(){
        long start=100*DAY;
        var people=json.createObjectNode();
        var signals=people.putObject("a").putObject("learningSignals");
        LearningMetrics.record(signals,start);
        LearningMetrics.record(signals,start+DAY);
        LearningMetrics.record(signals,start+7*DAY);
        var users=Map.of("a",new CommunityAccounts.Enrollment(start-100,1,"B"),
            "b",new CommunityAccounts.Enrollment(start,1,"A"),
            "old",new CommunityAccounts.Enrollment(0,0,null));
        var now=LearningMetrics.aggregate(users,people,start+7*DAY,1,0);
        assertEquals(2,now.get("registered"));
        assertEquals(1,now.get("started"));
        assertEquals(100L,now.get("medianMs"));
        assertArrayEquals(new int[]{1,0},(int[])now.get("eligible"));
        assertArrayEquals(new int[]{1,0},(int[])now.get("back"));
        assertArrayEquals(new int[]{1,1},(int[])LearningMetrics.aggregate(users,people,start+8*DAY,1,0).get("back"));
        var stopped=json.valueToTree(LearningMetrics.aggregate(users,people,start+8*DAY,1,start-1));
        assertEquals(0,stopped.at("/groups/B/1").asInt());
        assertEquals(1,stopped.at("/groups/A/0").asInt());
    }

    @Test void exercisesDoNotOvercountRetries(){
        var signals=json.createObjectNode();
        var event=json.createObjectNode().put("exercise",true).put("key","photo/0");
        for(boolean ok:new boolean[]{false,true,false})
            LearningMetrics.signal(signals,event.put("passed",ok),DAY);
        assertEquals(1,signals.path("exercises").size());
        assertTrue(signals.path("exercises").path("photo/0").asBoolean());
        assertThrows(IllegalArgumentException.class,()->LearningMetrics.signal(signals,event.put("key","unknown/0"),DAY));
        assertEquals(-1L,LearningMetrics.aggregate(Map.of(),json.createObjectNode(),DAY,0,0).get("medianMs"));
        assertEquals(1,LearningMetrics.day(16*3600000L));
    }
}
