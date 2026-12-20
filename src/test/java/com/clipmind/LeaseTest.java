package com.clipmind;

import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class LeaseTest {
    @Test void revocationIsIdempotentAndAttemptScoped() {
        var old=new StreamQueue.Lease();
        var next=new StreamQueue.Lease();
        var count=new AtomicInteger();
        old.attach(count::incrementAndGet);
        next.attach(()->fail("unrelated worker was cancelled"));
        old.revoke();
        old.revoke();
        assertEquals(1,count.get());
    }

    @Test void revokedBeforeStartCancelsLateAttachment() {
        var handle=new StreamQueue.Lease();
        var count=new AtomicInteger();
        handle.revoke();
        handle.attach(count::incrementAndGet);
        assertEquals(1,count.get());
    }
}
