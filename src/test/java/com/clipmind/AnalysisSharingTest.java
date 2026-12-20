package com.clipmind;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class AnalysisSharingTest {
    @Test void normalizeVideoButPreserveEpisode() {
        assertEquals(CourseIdentity.canonical("https://youtu.be/abcd?t=1&utm_term=test"),
                     CourseIdentity.canonical("https://www.youtube.com/watch?v=abcd&start=3"));
        assertNotEquals(CourseIdentity.canonical("https://bilibili.com/video/BV1?p=1"),
                        CourseIdentity.canonical("https://bilibili.com/video/BV1?p=2"));
    }
    @Test void contentAndImageChangesInvalidateOnlyThatChunk() {
        var id=CourseIdentity.fingerprint("photo","abc\r\ndef","");
        assertEquals(id,CourseIdentity.fingerprint("photo"," abc\ndef ",""));
        assertNotEquals(id,CourseIdentity.fingerprint("photo","abc\ndef","x"));
        assertNotEquals(id,CourseIdentity.fingerprint("photo","abc\ndefg",""));
        assertNotEquals(id,CourseIdentity.fingerprint("sheet","abc\ndef",""));
    }
    @Test void sharingIsOptInAndRespectsChapterExclusions() throws Exception {
        var json=new ObjectMapper();
        var cache=json.readTree("""
            {"a":{"fingerprint":"first","course":"photo"},"b":{"fingerprint":"second","course":"photo"}}
            """);
        ObjectNode draft=(ObjectNode)json.readTree("{\"chapters\":[{},{}]}");
        var raw=json.readTree("{\"chapters\":[{\"analysisId\":\"a\"},{\"analysisId\":\"b\"}]}");
        ObjectNode pack=(ObjectNode)json.readTree("{\"selection\":{\"skip\":[0]},\"course\":\"photo\"}");
        ObjectNode live=(ObjectNode)json.readTree("{\"chapters\":[{}]}");
        AnalysisSharing.bind(cache,pack,raw,draft);
        AnalysisSharing.publish(pack,draft,live,false);
        assertTrue(pack.get("reusable").isEmpty());
        AnalysisSharing.publish(pack,draft,live,true);
        assertEquals("second",pack.at("/reusable/0/fingerprint").asText());
        assertEquals(0,pack.at("/reusable/0/index").asInt());
        assertFalse(live.toString().contains("analysisId"));
        assertFalse(live.toString().contains("fingerprint"));
    }
}
