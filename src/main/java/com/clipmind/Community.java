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
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/community")
final class Community {
    private static final Set<String> COURSES = catalogIds();

    private static Set<String> catalogIds() {
        try (var data = Community.class.getResourceAsStream("/catalog.json")) {
            Set<String> ids = new HashSet<>();
            for (JsonNode course : new ObjectMapper().readTree(Objects.requireNonNull(data))) {
                String id = course.path("id").asText("");
                if (!id.matches("[a-z]+") || !ids.add(id) || course.path("lessons").size() != 3)
                    throw new IllegalStateException("Invalid catalog entry: " + id);
            }
            return Set.copyOf(ids);
        } catch (IOException ex) {
            throw new IllegalStateException("Cannot load course catalog", ex);
        }
    }

    static int courseCount() { return COURSES.size(); }

    static boolean isBuiltInCourse(String id) {
        return COURSES.contains(id);
    }

    record Revision(int chapter, String summary, Instant savedAt, String chapterTitle, Integer second) {
        boolean sameContent(Revision other) {
            return chapter == other.chapter && summary.equals(other.summary)
                && Objects.equals(chapterTitle, other.chapterTitle) && Objects.equals(second, other.second);
        }
    }
    record Feedback(String id, String username, int version, String kind, String text, Instant createdAt,
                    Integer resolvedIn) {}

    record Note(String id, String course, int chapter, String author, String summary, Instant publishedAt,
                String owner, boolean withdrawn, List<Revision> revisions, List<Feedback> feedback, Set<String> helpfulBy) {
        Note {
            revisions = revisions == null ? List.of(new Revision(chapter, summary, publishedAt, null, null)) : List.copyOf(revisions);
            feedback = feedback == null ? List.of() : List.copyOf(feedback);
            helpfulBy = helpfulBy == null ? Set.of() : Set.copyOf(helpfulBy);
        }

        Revision currentRevision() { return revisions.getLast(); }

        View view(String username) {
            return new View(id, course, chapter, author, summary, publishedAt,
                owner != null && owner.equals(username), withdrawn, revisions, feedback.size(), owner, helpfulBy.size(), helpfulBy.contains(username),
                currentRevision().chapterTitle(), currentRevision().second());
        }
    }
    record View(String id, String course, int chapter, String author, String summary, Instant publishedAt,
                boolean editable, boolean withdrawn, List<Revision> revisions, int feedbackCount,
                String contributor, int helpfulCount, boolean helpful, String chapterTitle, Integer second) {}
    record Contribution(String id, String course, int chapter, String summary, Instant publishedAt,
                        int helpfulCount, String recommendationId, String recommendationTitle, String chapterTitle, Integer second) {}

    private final ObjectMapper json;
    private final Recommendations recommendations;
    private final Path file;
    private final List<Note> notes;

    private final CommunityStore store;
    private final CourseTraffic traffic;

    Community(ObjectMapper json, String data, Recommendations recommendations) throws IOException {
        this(json, data, recommendations, new CommunityStore(json),new CourseTraffic(json,false));
    }

    @Autowired
    Community(ObjectMapper json, @Value("${clipmind.data}") String data, Recommendations recommendations,
              CommunityStore store, CourseTraffic traffic) throws IOException {
        this.traffic=traffic;
        this.store = store;
        this.json = json;
        this.recommendations = recommendations;
        this.file = Path.of(data).toAbsolutePath().resolveSibling("community-notes.json");
        this.notes = new ArrayList<>(Arrays.asList(json.readValue(store.read(file), Note[].class)));
    }

    @Autowired private Governance governance;
    private boolean allowed(Note note){return governance==null || !governance.flag("note",note.id());}
    synchronized List<Note> reviewable(){
        return notes.stream().filter(n->!n.withdrawn() && chapterCount(n.course())>0).toList();
    }

    synchronized List<Note> publishedNotes() {
        return notes.stream().filter(this::allowed).filter(n -> !n.withdrawn() && chapterCount(n.course())>0).toList();
    }

    @GetMapping("/note-traffic")
    Map<String,Long> traffic() {return traffic.popular();}

    @GetMapping("/notes/{course}")
    ResponseEntity<?> list(@PathVariable String course, HttpServletRequest request) throws IOException {
        if (chapterCount(course) == 0) return error(404, "未找到公开课程。");
        String username = CommunityAccounts.username(request);
        traffic.record(course);
        var response=ResponseEntity.ok().header("Cache-Control","no-store");
        if(username.isEmpty() && isBuiltInCourse(course))
            return response.contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .body(traffic.read(course,()->views(course,"")));
        return response.body(views(course,username));
    }

    private synchronized List<View> views(String course,String username) {
        return notes.stream().filter(this::allowed).filter(note -> note.course().equals(course))
                .filter(note -> !note.withdrawn() || username.equals(note.owner()))
                .sorted(Comparator.comparing(Note::publishedAt).reversed())
                .map(note -> note.view(username)).toList();
    }

    @GetMapping("/contributors/{username}")
    synchronized ResponseEntity<?> contributor(@PathVariable String username) {
        if (!username.matches("[a-z0-9_]{3,24}")) return error(404, "未找到贡献者。");
        return ResponseEntity.ok().body(notes.stream()
            .filter(this::allowed).filter(note -> !note.withdrawn() && username.equals(note.owner()))
            .sorted(Comparator.comparing(Note::publishedAt).reversed())
            .map(this::contribution)
            .filter(Objects::nonNull)
            .toList());
    }

    @PutMapping(value="/notes/{course}/{id}/helpful", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> helpful(@PathVariable String course, @PathVariable String id,
                                            @RequestBody JsonNode body, HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return error(401, "登录后可以标记有帮助。");
        int index = indexOf(course, id);
        if (index < 0 || notes.get(index).withdrawn()) return error(404, "未找到公开笔记。");

        Note note = notes.get(index);
        if (username.equals(note.owner())) return error(403, "作者不能标记自己的笔记。");
        JsonNode requested = body.path("helpful");
        if (!requested.isBoolean()) return error(400, "请选择是否标记有帮助。");

        Set<String> helpfulBy = new HashSet<>(note.helpfulBy());
        boolean changed = requested.asBoolean() ? helpfulBy.add(username) : helpfulBy.remove(username);
        if (changed) {
            note = new Note(note.id(), note.course(), note.chapter(), note.author(), note.summary(), note.publishedAt(),
                note.owner(), false, note.revisions(), note.feedback(), helpfulBy);
            save(note, index);
        }
        return ResponseEntity.ok(Map.of("helpful", note.helpfulBy().contains(username), "helpfulCount", note.helpfulBy().size()));
    }

    @PostMapping(value="/notes/{course}", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> publish(@PathVariable String course, @RequestBody JsonNode body,
                                            HttpServletRequest request) throws IOException {
        int chapterCount = chapterCount(course);
        if (chapterCount == 0) return error(404, "未找到公开课程。");
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return error(401, "登录后即可发布笔记。");
        Revision revision = revision(body, chapterCount, course.startsWith("external-"));
        if (revision == null) return invalidRevision();

        for (Note existing : notes) {
            if (!existing.withdrawn() && existing.course().equals(course) && username.equals(existing.owner())
                && existing.currentRevision().sameContent(revision)) {
                if(!allowed(existing))return error(409,"该笔记已由平台下架。");
                return ResponseEntity.ok(existing.view(username));
            }
        }

        if (notes.size() >= 500) return error(409, "本机共享笔记已达 500 条。");
        Note note = new Note(UUID.randomUUID().toString(), course, revision.chapter(), username, revision.summary(),
            revision.savedAt(), username, false, List.of(revision), List.of(), Set.of());
        save(note, -1);
        return ResponseEntity.status(201).body(note.view(username));
    }

    @PutMapping(value="/notes/{course}/{id}", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> update(@PathVariable String course, @PathVariable String id,
                                           @RequestBody JsonNode body, HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return error(401, "请先登录。");
        int index = indexOf(course, id);
        if (index < 0) return error(404, "未找到笔记。");
        Note current = notes.get(index);
        if (!username.equals(current.owner())) return error(403, "仅笔记作者可以修改。");
        JsonNode version = body.path("version");
        if (!version.isIntegralNumber() || !version.canConvertToInt()
            || version.intValue() != current.revisions().size()
            || !body.path("wasWithdrawn").isBoolean()
            || body.path("wasWithdrawn").asBoolean() != current.withdrawn()) {
            return error(409, "笔记状态已变化，请刷新后再提交。");
        }
        if (!body.path("withdrawn").isBoolean()) return error(400, "缺少发布状态。");
        boolean withdrawn = body.path("withdrawn").asBoolean();
        Revision revision = revision(body, chapterCount(course), course.startsWith("external-"));
        if (revision == null) return invalidRevision();
        boolean changed = !current.currentRevision().sameContent(revision);
        if (withdrawn && changed)
            return error(400, "撤回时请保留当前笔记和定位信息。");

        List<Revision> history = new ArrayList<>(current.revisions());
        if (changed) {
            if (history.size() >= 30) return error(409, "此笔记已达 30 个版本。");
            history.add(revision);
        }
        Note note = new Note(id, course, revision.chapter(), current.author(), revision.summary(),
            current.publishedAt(), username, withdrawn, history, current.feedback(), current.helpfulBy());
        save(note, index);
        return ResponseEntity.ok(note.view(username));
    }

    @GetMapping("/notes/{course}/{id}/feedback")
    synchronized ResponseEntity<?> feedback(@PathVariable String course, @PathVariable String id,
                                             HttpServletRequest request) {
        int index = indexOf(course, id);
        String username = CommunityAccounts.username(request);
        if (index < 0) return error(404, "未找到笔记。");
        Note note = notes.get(index);
        if (note.withdrawn() && !username.equals(note.owner())) return error(404, "未找到笔记。");
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(note.feedback());
    }

    @PostMapping(value="/notes/{course}/{id}/feedback", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> comment(@PathVariable String course, @PathVariable String id,
                                            @RequestBody JsonNode body, HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return error(401, "登录后可以留言。");
        int index = indexOf(course, id);
        if (index < 0 || notes.get(index).withdrawn()) return error(404, "未找到公开笔记。");
        Note note = notes.get(index);
        JsonNode version = body.path("version");
        String kind = body.path("kind").asText("");
        String text = body.path("text").asText("").strip();
        if (!version.isIntegralNumber() || !version.canConvertToInt() || version.intValue() < 1
            || version.intValue() > note.revisions().size() || !Set.of("comment", "correction").contains(kind)
            || !body.path("text").isTextual() || text.isEmpty() || text.length() > 600) {
            return error(400, "请选定版本及反馈类型，填写 1 至 600 字。");
        }
        for (Feedback existing : note.feedback()) {
            if (existing.username().equals(username) && existing.version() == version.intValue()
                && existing.kind().equals(kind) && existing.text().equals(text)) return ResponseEntity.ok(existing);
        }
        if (note.feedback().size() >= 60) return error(409, "这份笔记的反馈已达上限。");
        Feedback feedback = new Feedback(UUID.randomUUID().toString(), username, version.intValue(), kind, text, Instant.now(), null);
        List<Feedback> updated = new ArrayList<>(note.feedback());
        updated.add(feedback);
        saveFeedback(note, index, updated);
        return ResponseEntity.status(201).body(feedback);
    }

    @PutMapping(value="/notes/{course}/{id}/feedback/{feedbackId}", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> resolve(@PathVariable String course, @PathVariable String id,
                                            @PathVariable String feedbackId, @RequestBody JsonNode body,
                                            HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return error(401, "请先登录。");
        int index = indexOf(course, id);
        if (index < 0) return error(404, "未找到笔记。");
        Note note = notes.get(index);
        if (!username.equals(note.owner())) return error(403, "仅笔记作者可以处理纠错。");
        if (note.withdrawn()) return error(409, "重新公开后可以处理纠错。");

        Feedback item = findFeedback(note, feedbackId);
        if (item == null || !"correction".equals(item.kind())) return error(404, "未找到纠错。");
        JsonNode version = body.path("resolvedIn");
        if (!version.isNull() && (!version.isIntegralNumber() || !version.canConvertToInt()
            || version.intValue() <= item.version() || version.intValue() > note.revisions().size())) {
            return error(400, "请选择晚于反馈版本的已发布修订。");
        }
        var resolved = new Feedback(item.id(), item.username(), item.version(), item.kind(), item.text(),
            item.createdAt(), version.isNull() ? null : version.intValue());
        List<Feedback> updated = new ArrayList<>(note.feedback());
        updated.set(updated.indexOf(item), resolved);
        saveFeedback(note, index, updated);
        return ResponseEntity.ok(resolved);
    }

    @DeleteMapping(value="/notes/{course}/{id}/feedback/{feedbackId}", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> removeFeedback(@PathVariable String course, @PathVariable String id,
                                                   @PathVariable String feedbackId, HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return error(401, "请先登录。");
        int index = indexOf(course, id);
        if (index < 0) return error(404, "未找到笔记。");
        Note note = notes.get(index);
        Feedback item = findFeedback(note, feedbackId);
        if (item == null || (note.withdrawn() && !username.equals(item.username())))
            return error(404, "未找到反馈。");
        if (!username.equals(item.username())) return error(403, "只能删除自己的反馈。");

        List<Feedback> updated = new ArrayList<>(note.feedback());
        updated.remove(item);
        saveFeedback(note, index, updated);
        return ResponseEntity.noContent().build();
    }

    private static Feedback findFeedback(Note note, String id) {
        return note.feedback().stream().filter(item -> item.id().equals(id)).findFirst().orElse(null);
    }

    private void saveFeedback(Note note, int index, List<Feedback> feedback) throws IOException {
        save(new Note(note.id(), note.course(), note.chapter(), note.author(), note.summary(), note.publishedAt(),
            note.owner(), note.withdrawn(), note.revisions(), feedback, note.helpfulBy()), index);
    }

    private Recommendations.Entry publicRecommendation(String course) {
        return course.startsWith("external-")
            ? recommendations.publicEntry(course.substring("external-".length()))
            : null;
    }

    private int chapterCount(String course) {
        if (isBuiltInCourse(course)) return 3;
        return publicRecommendation(course) == null ? 0 : 1;
    }

    private Contribution contribution(Note note) {
        Recommendations.Entry external = publicRecommendation(note.course());
        if (!COURSES.contains(note.course()) && external == null) return null;
        return new Contribution(note.id(), note.course(), note.chapter(), note.summary(),
            note.publishedAt(), note.helpfulBy().size(),
            external == null ? null : external.id(),
            external == null ? null : external.title(),
            note.currentRevision().chapterTitle(), note.currentRevision().second());
    }

    private int indexOf(String course, String id) {
        if (chapterCount(course) == 0) return -1;
        for (int index = 0; index < notes.size(); index++) {
            Note note = notes.get(index);
            if (allowed(note) && note.course().equals(course) && note.id().equals(id)) return index;
        }
        return -1;
    }

    private void save(Note note, int index) throws IOException {
        List<Note> updated = new ArrayList<>(notes);
        if (index < 0) updated.add(note);
        else updated.set(index, note);
        store.write(file, updated);
        if (index < 0) notes.add(note);
        else notes.set(index, note);
        traffic.invalidate(note.course());
    }

    private static Revision revision(JsonNode body, int chapterCount, boolean external) {
        JsonNode chapter = body.path("chapter");
        String summary = body.path("summary").asText("").strip();
        if (!chapter.isIntegralNumber() || !chapter.canConvertToInt() || chapter.intValue() < 0 || chapter.intValue() >= chapterCount
            || !body.path("summary").isTextual() || summary.isEmpty() || summary.length() > 600) return null;
        JsonNode title = body.path("chapterTitle");
        JsonNode time = body.path("second");
        if ((!title.isMissingNode() && !title.isNull() && !title.isTextual())
            || (!time.isMissingNode() && !time.isNull()
                && (!time.isIntegralNumber() || !time.canConvertToInt()
                    || time.intValue() < 0 || time.intValue() > 359_999))) return null;
        String chapterTitle = title.asText("").strip();
        Integer second = time.isIntegralNumber() ? time.intValue() : null;
        if (chapterTitle.length() > 80 || (!external && (!chapterTitle.isEmpty() || second != null))) return null;
        return new Revision(chapter.intValue(), summary, Instant.now(), chapterTitle.isEmpty() ? null : chapterTitle, second);
    }

    private static ResponseEntity<?> invalidRevision() {
        return error(400, "请检查章节、时间点和笔记长度。章节名最多 80 字，摘要须为 1 至 600 字，时间点不能超过 99:59:59。");
    }

    @ExceptionHandler(IOException.class)
    ResponseEntity<?> failedSave() {
        return error(503, "保存失败，请检查数据目录后重试。");
    }

    static ResponseEntity<?> error(int status, String message) {
        return ResponseEntity.status(status).body(Map.of("message", message));
    }
}
