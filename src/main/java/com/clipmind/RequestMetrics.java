package com.clipmind;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.*;
import java.util.concurrent.atomic.LongAdder;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@Order(-110)
final class RequestMetrics extends OncePerRequestFilter {
    private static final Logger LOG=LoggerFactory.getLogger(RequestMetrics.class);
    private final LongAdder requests=new LongAdder(), client=new LongAdder(), failed=new LongAdder(),
            slow=new LongAdder(), nanos=new LongAdder(), throttled=new LongAdder();

    static final String TRACE="clipmind.trace";
    private final Window dispatch=new Window(), retrieval=new Window(), answers=new Window();
    private final LongAdder noEvidence=new LongAdder(), searchErrors=new LongAdder(), answerErrors=new LongAdder();

    // Exact nearest-rank percentile over a bounded window. No request identifiers or payloads retained.
    static final class Window {
        final long[] values=new long[128];
        private long count;
        synchronized void add(long ns) {
            values[(int)(count++%values.length)]=ns;
        }
        synchronized void export(String prefix,Map<String,Long> out) {
            int size=(int)Math.min(values.length,count);
            long[] copy=Arrays.copyOf(values,size);
            Arrays.sort(copy);
            out.put(prefix+"Count",count);
            out.put(prefix+"P95",size==0 ? 0L : copy[(int)Math.ceil(size*.95)-1]);
        }
    }

    void retrieved(long ns, boolean empty) {
        retrieval.add(ns);
        if(empty)noEvidence.increment();
    }

    void answered(String trace,long ns,String failedStage) {
        answers.add(ns);
        if(failedStage!=null) {
            answerErrors.increment();
            if(failedStage.equals("retrieval"))searchErrors.increment();
        }
        if(failedStage!=null || ns>=1_000_000_000L)
            LOG.warn("assistant trace={} stage={} elapsed_ms={}",trace,failedStage==null?"complete":failedStage,ns/1_000_000L);
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest req) {
        return !req.getRequestURI().startsWith("/api/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest req, HttpServletResponse res, FilterChain chain)
            throws ServletException, IOException {
        long start=System.nanoTime();
        String trace=UUID.randomUUID().toString();
        req.setAttribute(TRACE,trace);
        res.setHeader("X-Request-ID",trace);
        boolean completed=false;
        try {
            chain.doFilter(req,res);
            completed=true;
        } finally {
            // Measure the initial dispatch only. Never retain paths, account names or submitted data.
            record(completed ? res.getStatus() : 500, System.nanoTime()-start,trace);
        }
    }

    void record(int status,long elapsed,String trace) {
        dispatch.add(elapsed);
        requests.increment();
        nanos.add(elapsed);
        if(status>=500) failed.increment();
        else if(status>=400) client.increment();
        if(status==429) throttled.increment();
        if(elapsed>=1_000_000_000L) slow.increment();
        if(status>=500 || elapsed>=1_000_000_000L)
            LOG.warn("api_dispatch trace={} status={} elapsed_ms={}",trace,status,elapsed/1_000_000L);
    }

    Map<String,Long> snapshot() {
        var result=new LinkedHashMap<>(Map.of("requests",requests.sum(),"client",client.sum(),"failed",failed.sum(),
                "slow",slow.sum(),"throttled",throttled.sum(),"nanos",nanos.sum()));
        dispatch.export("dispatch",result);
        retrieval.export("search",result);
        answers.export("answer",result);
        result.put("emptyCount",noEvidence.sum());
        result.put("searchErrors",searchErrors.sum());
        result.put("answerErrors",answerErrors.sum());
        return result;
    }
}
