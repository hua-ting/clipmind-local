package com.clipmind;

import static org.junit.jupiter.api.Assertions.*;
import com.fasterxml.jackson.databind.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import java.util.*;
import java.nio.file.Path;

class KnowledgeSearchTest {
    @TempDir Path temp;
    final ObjectMapper mapper=new ObjectMapper().findAndRegisterModules();
    @Test void boundariesAndOverlap() {
        var out=new ArrayList<KnowledgeSearch.Source>();
        KnowledgeSearch.chunk(out,"title","#course/photo","甲".repeat(850));
        assertEquals(3,out.size());
        assertTrue(out.stream().allMatch(s->s.text().length()<=360));
        assertEquals(914,out.stream().mapToInt(s->s.text().length()).sum());
    }
    @Test void lexicalFallbackAndAbstention() throws Exception {
        var rec=new Recommendations(mapper,temp.toString());
        var hub=new LearningHub(mapper,rec,temp.toString(),"");
        var worker=new LocalWorker("missing",temp.toString(),mapper);
        var library=new Library(temp.toString(),mapper,worker);
        try {
            var search=new KnowledgeSearch(mapper,new Community(mapper,temp.toString(),rec),hub,library,worker);
            var result=search.find("SUMIF","all");
            assertFalse(result.semantic());
            assertEquals("#course/sheet/2",result.sources().getFirst().link());
            assertTrue(search.find("SUMIF","photo").sources().isEmpty());
            var audio=search.find("视频转场的音频能提前入声吗","all").sources().getFirst();
            assertEquals("#course/cut/2",audio.link());
            assertFalse(audio.text().contains("视频转场"),"search metadata must never be cited");
            assertTrue(search.find("星际航行","all").sources().isEmpty());
        } finally {worker.close();library.shutdown();}
    }
    @Test void modelChunkFormats() throws Exception {
        assertEquals("证据",AnswerModel.token(mapper.readTree("{\"message\":{\"content\":\"证据\"}}"),false));
        assertEquals("来源",AnswerModel.token(mapper.readTree("{\"choices\":[{\"delta\":{\"content\":\"来源\"}}]}"),true));
    }
}
