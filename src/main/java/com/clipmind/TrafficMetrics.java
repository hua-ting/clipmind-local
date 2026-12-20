package com.clipmind;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@RestController
@ConditionalOnProperty(name="clipmind.metrics",havingValue="true")
final class TrafficMetrics {
    private final CourseTraffic traffic;
    TrafficMetrics(CourseTraffic traffic){this.traffic=traffic;}
    @GetMapping("/api/performance")
    Map<String,Long> stats(){return traffic.metrics();}
}
