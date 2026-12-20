package com.clipmind;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import java.io.IOException;
import static org.junit.jupiter.api.Assertions.*;

class RequestMetricsTest {
    @Test void rollingP95AndStreamingFailures() {
        var metrics=new RequestMetrics();
        for(int i=1;i<=140;i++)metrics.retrieved(i,i==3);
        metrics.answered("test",800L,"retrieval");
        metrics.answered("test",900L,null);
        var s=metrics.snapshot();
        assertEquals(134L,s.get("searchP95"));
        assertEquals(140L,s.get("searchCount"));
        assertEquals(1L,s.get("emptyCount"));
        assertEquals(1L,s.get("searchErrors"));
        assertEquals(1L,s.get("answerErrors"));
        assertEquals(900L,s.get("answerP95"));
    }

    @Test void countsInitialDispatchEvenOnExceptions() throws Exception {
        var metrics=new RequestMetrics();
        var res=new MockHttpServletResponse();
        var req=new MockHttpServletRequest("GET","/api/community/hub");
        assertThrows(IOException.class,()->metrics.doFilter(req,res,(r,s)->{ throw new IOException(); }));
        metrics.doFilter(req,res,(r,s)->res.setStatus(429));
        metrics.doFilter(new MockHttpServletRequest("GET","/index.html"),res,(r,s)->{});
        assertEquals(req.getAttribute(RequestMetrics.TRACE),res.getHeader("X-Request-ID"));
        assertNotNull(res.getHeader("X-Request-ID"));
        metrics.record(200,1_000_000_000L,"test");
        var snapshot=metrics.snapshot();
        assertEquals(3L,snapshot.get("requests"));
        for (String k : new String[]{"client","failed","slow","throttled"}) assertEquals(1L,snapshot.get(k));
    }
}
