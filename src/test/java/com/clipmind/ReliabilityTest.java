package com.clipmind;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.server.ResponseStatusException;

import java.nio.file.*;
import java.nio.file.attribute.FileTime;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class ReliabilityTest {
    @TempDir Path root;
    private final ObjectMapper json=new ObjectMapper();

    @Test void limitsAreScopedToUserAndKind() {
        var limits=new RequestLimits();
        var req=new MockHttpServletRequest("POST","/api/community/assistant/ask");
        req.setServletPath(req.getRequestURI());
        for(int i=0;i<40;i++)assertEquals(0,limits.retryAfter(req,"amy"));
        assertTrue(limits.retryAfter(req,"amy")>0);
        assertEquals(0,limits.retryAfter(req,"bob"));
        req.setServletPath("/api/community/hub/save");
        assertEquals(0,limits.retryAfter(req,"amy"));
        req.setMethod("GET");
        for(int i=0;i<500;i++)assertEquals(0,limits.retryAfter(req,"amy"));
    }

    @Test void simultaneousMissesUseOneSnapshot() throws Exception {
        var cache=new CourseTraffic(json,true);
        var loads=new AtomicInteger();
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
            var start=new CountDownLatch(1);
            var futures=new ArrayList<Future<byte[]>>();
            for(int i=0;i<25;i++)futures.add(pool.submit(()->{
                start.await();
                return cache.read("photo",loads::incrementAndGet);
            }));
            start.countDown();
            for(var f:futures)assertArrayEquals(new byte[]{'1'},f.get(5,TimeUnit.SECONDS));
        }
        assertEquals(1,loads.get());
        assertEquals(24L,cache.metrics().get("memory"));
    }

    @Test void oldFillCannotRepopulateAfterWithdrawal() throws Exception {
        var cache=new CourseTraffic(json,true);
        var started=new CountDownLatch(1);
        var release=new CompletableFuture<Void>();
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
            var first=pool.submit(()->cache.read("photo",()->{
                started.countDown();
                release.orTimeout(5,TimeUnit.SECONDS).join();
                return List.of("old");
            }));
            assertTrue(started.await(5,TimeUnit.SECONDS));
            cache.invalidate("photo");
            byte[] updated=cache.read("photo",List::of);
            release.complete(null);
            assertFalse(Arrays.equals(first.get(),updated));
            assertArrayEquals(updated,cache.read("photo",()->fail("unexpected miss")));
        }
    }

    @Test void pendingQuotaSurvivesRestartAndExpiredTicketsFreeCapacity() throws Exception {
        var library=new Library(root.toString(),json,null);
        var uploads=new Uploads(library,json);
        uploads.load();
        var start=new Uploads.Start("clip.mp4",Uploads.MAX);
        var first=uploads.start(start);
        var second=uploads.start(start);
        assertThrows(ResponseStatusException.class,()->uploads.start(start));
        Path manifest=root.resolve(".transfers").resolve(first.id().toString()).resolve("ticket.json");
        Files.setLastModifiedTime(manifest,FileTime.fromMillis(System.currentTimeMillis()-Uploads.TTL-1000));
        var restarted=new Uploads(library,json);
        restarted.load();
        assertFalse(Files.exists(manifest));
        assertEquals(second,restarted.status(second.id()).getBody());
        restarted.start(start);
        assertThrows(ResponseStatusException.class,()->restarted.start(start));
        restarted.cancel(second.id());
        restarted.cancel(second.id());
        restarted.start(start);
    }

    @Test void badPartsNeverEnterTheLibrary() throws Exception {
        var library=new Library(root.toString(),json,null);
        var uploads=new Uploads(library,json);
        uploads.load();
        assertThrows(ResponseStatusException.class,()->uploads.start(new Uploads.Start("../clip.mp4",3)));
        var ticket=uploads.start(new Uploads.Start("clip.mp3",3));
        var request=new MockHttpServletRequest();
        request.setContent(new byte[]{1,2,3});
        request.addHeader("X-Part-SHA256","0".repeat(64));
        assertThrows(ResponseStatusException.class,()->uploads.put(ticket.id(),1,request));
        assertThrows(ResponseStatusException.class,()->uploads.put(ticket.id(),0,request));
        assertThrows(ResponseStatusException.class,()->uploads.complete(ticket.id()));
        assertTrue(library.all().isEmpty());
    }
}
