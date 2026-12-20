package com.clipmind;

import com.clipmind.storage.CommunityStore;
import org.springframework.beans.factory.annotation.Autowired;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.nio.file.Path;
import java.time.Instant;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

@RestController
@RequestMapping("/api/community/progress")
final class AccountProgress {
    record Course(Set<Integer> done, boolean passed, Integer current, long updated) {}
    record Recommendation(boolean completed, long updated) {}
    record Bookmark(boolean saved, long updated) {}
    record Review(boolean active, Integer stage, Long due, long updated) {}
    record Progress(Map<String, Course> courses, Map<String, Recommendation> recommendations,
                    Map<String, Bookmark> bookmarks, Map<String, Review> reviews) {
        Progress {
            bookmarks = bookmarks == null ? Map.of() : bookmarks;
            reviews = reviews == null ? Map.of() : reviews;
        }
    }
    record View(String username, Map<String, Course> courses, Map<String, Recommendation> recommendations,
                Map<String, Bookmark> bookmarks, Map<String, Review> reviews) {}

    private static final Progress EMPTY = new Progress(Map.of(), Map.of(), Map.of(), Map.of());
    private final ObjectMapper json;
    private final Path file;
    private final Map<String, Progress> users = new HashMap<>();

    private final CommunityStore store;

    AccountProgress(ObjectMapper json, String data) throws IOException {
        this(json, data, new CommunityStore(json));
    }

    @Autowired
    AccountProgress(ObjectMapper json, @Value("${clipmind.data}") String data, CommunityStore store) throws IOException {
        this.store = store;
        this.json = json;
        file = Path.of(data).toAbsolutePath().resolveSibling("community-learning-progress.json");
        users.putAll(json.readValue(store.read(file),
            json.getTypeFactory().constructMapType(HashMap.class, String.class, Progress.class)));
    }

    @GetMapping
    synchronized ResponseEntity<?> read(HttpServletRequest request) {
        String username = CommunityAccounts.username(request);
        return respond(username, users.getOrDefault(username, EMPTY));
    }

    // User-based cosine similarity. No profile or individual vote leaves the service.
    @GetMapping("/neighbors")
    synchronized ResponseEntity<?> neighbors(HttpServletRequest request) {
        String user=CommunityAccounts.username(request);
        return ResponseEntity.ok().header("Cache-Control","no-store").body(
            user.isEmpty()?Map.of():suggestions(users,user));
    }

    private static Map<String,Double> signals(Progress p) {
        Map<String,Double> weights=new HashMap<>();
        p.bookmarks.forEach((id,b)->{if(b.saved && Community.isBuiltInCourse(id))weights.put(id,1.0);});
        p.courses.forEach((id,c)->{
            if(Community.isBuiltInCourse(id))
                weights.merge(id,0.5+c.done.size()*0.5+(c.passed?1:0),Double::sum);
        });
        return weights;
    }

    static Map<String,Integer> suggestions(Map<String,Progress> users,String user) {
        var me=signals(users.getOrDefault(user,EMPTY));
        if(me.isEmpty())return Map.of();
        double norm=Math.sqrt(me.values().stream().mapToDouble(x->x*x).sum());
        Map<String,Double> scores=new HashMap<>();
        Map<String,Integer> support=new HashMap<>();
        for(var entry:users.entrySet()){
            if(user.equals(entry.getKey()))continue;
            var other=signals(entry.getValue());
            double dot=other.entrySet().stream().mapToDouble(e->me.getOrDefault(e.getKey(),0.0)*e.getValue()).sum();
            if(dot==0)continue;
            double similarity=dot/(norm*Math.sqrt(other.values().stream().mapToDouble(x->x*x).sum()));
            other.forEach((id,weight)->{
                if(!me.containsKey(id)){
                    scores.merge(id,weight*similarity,Double::sum);
                    support.merge(id,1,Integer::sum);
                }
            });
        }
        Map<String,Integer> result=new HashMap<>();
        scores.forEach((id,score)->{
            if(support.get(id)>=3)result.put(id,Math.min(6,1+(int)Math.floor(score)));
        });
        return result;
    }

    @PostMapping(headers="X-ClipMind=local")
    synchronized ResponseEntity<?> merge(@RequestBody JsonNode body, HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "请登录后同步进度。");
        if (!username.equals(body.path("username").asText())) return Community.error(409, "登录账号已变化。");
        JsonNode courses = body.path("courses");
        JsonNode recommendations = body.path("recommendations");
        JsonNode bookmarks = body.path("bookmarks");
        JsonNode reviews = body.path("reviews");
        if (!courses.isObject() || courses.size() > Community.courseCount() || !recommendations.isObject() || recommendations.size() > 500
            || !optionalMap(bookmarks, Community.courseCount()) || !optionalMap(reviews, Community.courseCount() * 3)) return invalid();

        Progress current = users.getOrDefault(username, EMPTY);
        Map<String, Course> byCourse = new HashMap<>(current.courses());
        Map<String, Recommendation> byRecommendation = new HashMap<>(current.recommendations());
        Map<String, Bookmark> byBookmark = new HashMap<>(current.bookmarks());
        Map<String, Review> byReview = new HashMap<>(current.reviews());
        long maxUpdated = Instant.now().toEpochMilli() + 60_000;

        var courseEntries = courses.fields();
        while (courseEntries.hasNext()) {
            var entry = courseEntries.next();
            Course value = course(entry.getValue(), maxUpdated);
            if (!Community.isBuiltInCourse(entry.getKey()) || value == null) return invalid();
            byCourse.merge(entry.getKey(), value, AccountProgress::mergeCourse);
        }
        var recommendationEntries = recommendations.fields();
        while (recommendationEntries.hasNext()) {
            var entry = recommendationEntries.next();
            JsonNode timestamp = entry.getValue().path("updated");
            JsonNode completed = entry.getValue().path("completed");
            if (!entry.getKey().matches("[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}")
                || !validTimestamp(timestamp) || !completed.isBoolean()) return invalid();
            Recommendation value = new Recommendation(completed.asBoolean(), Math.min(timestamp.longValue(), maxUpdated));
            byRecommendation.merge(entry.getKey(), value, (old, next) -> old.updated() <= next.updated() ? next : old);
        }

        var bookmarkEntries = bookmarks.fields();
        while (bookmarkEntries.hasNext()) {
            var entry = bookmarkEntries.next();
            JsonNode value = entry.getValue();
            if (!Community.isBuiltInCourse(entry.getKey()) || !value.path("saved").isBoolean()
                || !validTimestamp(value.path("updated"))) return invalid();
            Bookmark bookmark = new Bookmark(value.path("saved").asBoolean(), boundedTimestamp(value, maxUpdated));
            byBookmark.merge(entry.getKey(), bookmark, (old, next) -> old.updated() <= next.updated() ? next : old);
        }
        var reviewEntries = reviews.fields();
        while (reviewEntries.hasNext()) {
            var entry = reviewEntries.next();
            Review review = review(entry.getValue(), maxUpdated);
            if (!validCardId(entry.getKey()) || review == null) return invalid();
            byReview.merge(entry.getKey(), review, (old, next) -> old.updated() <= next.updated() ? next : old);
        }

        if (byRecommendation.size() > 500) return Community.error(409, "推荐课程进度已达保存上限。");
        Progress update = new Progress(byCourse, byRecommendation, byBookmark, byReview);
        if (!update.equals(current)) {
            Map<String, Progress> copy = new HashMap<>(users);
            copy.put(username, update);
            store.write(file, copy);
            users.put(username, update);
        }
        return respond(username, update);
    }

    synchronized Map<String,Map<String,Integer>> participation() {
        var result=new HashMap<String,Map<String,Integer>>();
        for(var progress:users.values())progress.courses().forEach((id,c)->{
            if(c.current()==null && c.done().isEmpty() && !c.passed())return;
            var counts=result.computeIfAbsent(id,k->new HashMap<>());
            counts.merge("started",1,Integer::sum);
            if(c.passed() && c.done().size()==3)counts.merge("finished",1,Integer::sum);
            else {
                int next=0;
                while(next<3 && c.done().contains(next)) next++;
                counts.merge("step"+next,1,Integer::sum);
            }
        });
        return result;
    }

    private static Course course(JsonNode value, long maxUpdated) {
        JsonNode lessons = value.path("done");
        JsonNode passed = value.path("passed");
        JsonNode current = value.path("current");
        JsonNode updated = value.path("updated");
        if (!lessons.isArray() || lessons.size() > 3 || !passed.isBoolean() || !validTimestamp(updated)
            || (!current.isMissingNode() && !current.isNull()
                && (!current.isIntegralNumber() || !current.canConvertToInt() || current.intValue() < 0 || current.intValue() > 3))) return null;
        Set<Integer> done = new HashSet<>();
        for (JsonNode lesson : lessons) {
            if (!lesson.isIntegralNumber() || !lesson.canConvertToInt() || lesson.intValue() < 0 || lesson.intValue() >= 3) return null;
            done.add(lesson.intValue());
        }
        return new Course(Set.copyOf(done), passed.asBoolean(), current.isIntegralNumber() ? current.intValue() : null,
            Math.min(updated.longValue(), maxUpdated));
    }

    private static Course mergeCourse(Course old, Course next) {
        Set<Integer> done = new HashSet<>(old.done());
        done.addAll(next.done());
        Integer current = old.current();
        if (next.current() != null && (current == null || old.updated() <= next.updated())) current = next.current();
        return new Course(Set.copyOf(done), old.passed() || next.passed(), current, Math.max(old.updated(), next.updated()));
    }

    private static boolean optionalMap(JsonNode node, int limit) {
        return node.isMissingNode() || (node.isObject() && node.size() <= limit);
    }

    private static boolean validCardId(String id) {
        int slash = id.indexOf('/');
        return slash > 0 && id.length() == slash + 2
            && id.charAt(slash + 1) >= '0' && id.charAt(slash + 1) <= '2'
            && Community.isBuiltInCourse(id.substring(0, slash));
    }

    private static Review review(JsonNode value, long maxUpdated) {
        if (!value.path("active").isBoolean() || !validTimestamp(value.path("updated"))) return null;
        long updated = boundedTimestamp(value, maxUpdated);
        if (!value.path("active").asBoolean()) return new Review(false, null, null, updated);
        JsonNode stage = value.path("stage");
        JsonNode due = value.path("due");
        if (!stage.isIntegralNumber() || !stage.canConvertToInt() || stage.intValue() < 0 || stage.intValue() > 5
            || !validTimestamp(due) || due.longValue() > 253_402_300_799_999L) return null;
        return new Review(true, stage.intValue(), due.longValue(), updated);
    }

    private static long boundedTimestamp(JsonNode value, long maximum) {
        return Math.min(value.path("updated").longValue(), maximum);
    }

    private static boolean validTimestamp(JsonNode value) {
        return value.isIntegralNumber() && value.canConvertToLong() && value.longValue() >= 0;
    }

    private static ResponseEntity<?> respond(String username, Progress progress) {
        return ResponseEntity.ok().header("Cache-Control", "no-store")
            .body(new View(username, progress.courses(), progress.recommendations(), progress.bookmarks(), progress.reviews()));
    }

    private static ResponseEntity<?> invalid() {
        return Community.error(400, "学习进度格式无效。");
    }

    @ExceptionHandler(IOException.class)
    ResponseEntity<?> failedSave() {
        return Community.error(503, "学习进度暂未保存，请稍后重试。");
    }
}
