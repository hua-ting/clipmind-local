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
import java.net.URI;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/community/recommendations")
final class Recommendations {
    private static final Set<String> CATEGORIES = Set.of(
        "办公技能", "摄影剪辑", "语言学习", "设计创作", "学习方法", "生活技能", "其他"
    );

    static boolean isCategory(String category) {
        return CATEGORIES.contains(category);
    }

    record Entry(String id, String title, String creator, String category, String reason,
                 String url, String contributor, Instant publishedAt, boolean withdrawn,
                 String difficulty, String audience, String advice) {
        Entry {
            // Older catalogs predate the optional study guide.
            if (difficulty == null) difficulty = "";
            if (audience == null) audience = "";
            if (advice == null) advice = "";
        }
        View view(String username) {
            return new View(id, title, creator, category, reason, url, contributor,
                publishedAt, withdrawn, contributor.equals(username), difficulty, audience, advice);
        }
    }

    record View(String id, String title, String creator, String category, String reason,
                String url, String contributor, Instant publishedAt, boolean withdrawn, boolean editable,
                String difficulty, String audience, String advice) {}

    private final ObjectMapper json;
    private final Path file;
    private final List<Entry> entries;

    private final CommunityStore store;

    Recommendations(ObjectMapper json, String data) throws IOException {
        this(json, data, new CommunityStore(json));
    }

    @Autowired
    Recommendations(ObjectMapper json, @Value("${clipmind.data}") String data, CommunityStore store) throws IOException {
        this.store = store;
        this.json = json;
        file = Path.of(data).toAbsolutePath().resolveSibling("community-recommendations.json");
        entries = new ArrayList<>(Arrays.asList(json.readValue(store.read(file), Entry[].class)));
    }

    @Autowired private Governance governance;
    private boolean allowed(Entry e){return governance==null || !governance.flag("source",e.id());}
    synchronized List<Entry> reviewable(){return entries.stream().filter(e->!e.withdrawn()).toList();}

    synchronized Entry publicEntry(String id) {
        return entries.stream().filter(entry -> entry.id().equals(id) && !entry.withdrawn() && allowed(entry))
            .findFirst().orElse(null);
    }

    synchronized Map<String, String> publicTitles() {
        Map<String, String> titles = new HashMap<>();
        for (Entry entry : entries) {
            if (!entry.withdrawn() && allowed(entry)) titles.put(entry.id(), entry.title());
        }
        return titles;
    }

    @GetMapping
    synchronized ResponseEntity<?> list(HttpServletRequest request) {
        String username = CommunityAccounts.username(request);
        return ResponseEntity.ok().header("Cache-Control", "no-store")
            .body(entries.stream().filter(this::allowed).filter(e -> !e.withdrawn() || e.contributor().equals(username))
                .sorted(Comparator.comparing(Entry::publishedAt).reversed())
                .map(e -> e.view(username)).toList());
    }

    @PostMapping(headers="X-ClipMind=local")
    synchronized ResponseEntity<?> publish(@RequestBody JsonNode body, HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "登录后才能推荐课程。");

        String title = field(body, "title", 80);
        String creator = field(body, "creator", 60);
        String category = field(body, "category", 20);
        String reason = field(body, "reason", 400);
        String difficulty = field(body, "difficulty", 12);
        String audience = field(body, "audience", 100);
        String advice = field(body, "advice", 300);
        if (!validGuide(body)) return Community.error(400, "请检查课程难度、适合人群和学习建议。");
        String url = courseUrl(field(body, "url", 1200));
        if (title.isEmpty() || creator.isEmpty() || !isCategory(category) || reason.isEmpty() || url == null)
            return Community.error(400, "请填写课程标题、作者、分类、推荐理由和有效的 HTTPS 来源链接。");
        if (!body.path("confirmedFree").isBoolean() || !body.path("confirmedFree").asBoolean())
            return Community.error(400, "请确认这门课程可在原站免费学习。");

        for (Entry entry : entries) {
            if (entry.withdrawn() || !urlKey(entry.url()).equals(urlKey(url))) continue;
            if(!allowed(entry))return Community.error(409,"该课程已由平台下架。");
            if (entry.contributor().equals(username) && entry.title().equals(title)
                && entry.creator().equals(creator) && entry.category().equals(category)
                && entry.reason().equals(reason) && entry.url().equals(url)
                && entry.difficulty().equals(difficulty) && entry.audience().equals(audience)
                && entry.advice().equals(advice)) {
                return ResponseEntity.ok(entry.view(username));
            }
            return Community.error(409, "这个课程链接已有人推荐。");
        }

        if (entries.size() >= 500) return Community.error(409, "本机课程推荐已达上限。");
        Entry entry = new Entry(UUID.randomUUID().toString(), title, creator, category, reason, url,
            username, Instant.now(), false, difficulty, audience, advice);
        save(entry, -1);
        return ResponseEntity.status(201).body(entry.view(username));
    }

    @PutMapping(value="/{id}", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> visibility(@PathVariable String id, @RequestBody JsonNode body,
                                               HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "请先登录。");
        for (int index = 0; index < entries.size(); index++) {
            Entry entry = entries.get(index);
            if (!entry.id().equals(id)) continue;
            if(!allowed(entry))return Community.error(409,"该课程已由平台下架。");
            if (!entry.contributor().equals(username))
                return Community.error(403, "仅推荐人可以更改状态。");
            if (body.has("guide")) {
                var guide = body.path("guide");
                if (!guide.isObject() || !validGuide(guide))
                    return Community.error(400,"请检查课程难度、适合人群和学习建议。");
                Entry revised = new Entry(id, entry.title(), entry.creator(), entry.category(), entry.reason(),
                    entry.url(), username, entry.publishedAt(), entry.withdrawn(), field(guide,"difficulty",12),
                    field(guide,"audience",100), field(guide,"advice",300));
                save(revised,index);
                return ResponseEntity.ok(revised.view(username));
            }
            if (!body.path("withdrawn").isBoolean()) return Community.error(400, "请选择推荐状态。");

            boolean withdrawn = body.path("withdrawn").asBoolean();
            if (entry.withdrawn() == withdrawn) return ResponseEntity.ok(entry.view(username));
            if (!withdrawn && entries.stream().anyMatch(e -> !e.withdrawn() && urlKey(e.url()).equals(urlKey(entry.url()))))
                return Community.error(409, "这个课程链接已有公开推荐。");
            Entry updated = new Entry(id, entry.title(), entry.creator(), entry.category(), entry.reason(),
                entry.url(), username, entry.publishedAt(), withdrawn, entry.difficulty(), entry.audience(), entry.advice());
            save(updated, index);
            return ResponseEntity.ok(updated.view(username));
        }
        return Community.error(404, "未找到课程推荐。");
    }

    private static boolean validGuide(JsonNode body) {
        for (String key : List.of("difficulty","audience","advice")) {
            if (!body.has(key)) continue;
            JsonNode value = body.get(key);
            if (!value.isTextual() || value.asText().length() > (key.equals("advice") ? 300 : 100)) return false;
        }
        return Set.of("", "零基础", "入门", "进阶").contains(body.path("difficulty").asText().strip());
    }

    private static String field(JsonNode body, String field, int limit) {
        JsonNode value = body.path(field);
        if (!value.isTextual()) return "";
        String text = value.asText().strip();
        return text.length() <= limit ? text : "";
    }

    private static String courseUrl(String value) {
        try {
            URI uri = URI.create(value).normalize();
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                || uri.getRawUserInfo() != null || (uri.getPort() != -1 && uri.getPort() != 443)) return null;
            String host = uri.getHost().toLowerCase(Locale.ROOT).replaceFirst("[.]$", "");
            if (!host.contains(".") || host.endsWith(".local") || host.endsWith(".localhost")
                || host.matches("[0-9.]+") || host.startsWith("[")) return null;
            String path = uri.getRawPath();
            return URI.create("https://" + host + (path.isEmpty() ? "/" : path)
                + (uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery())
                + (uri.getRawFragment() == null ? "" : "#" + uri.getRawFragment())).toASCIIString();
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    private static String urlKey(String url) {
        return CourseIdentity.canonical(url);
    }

    private void save(Entry entry, int index) throws IOException {
        List<Entry> next = new ArrayList<>(entries);
        if (index < 0) next.add(entry);
        else next.set(index, entry);
        store.write(file, next);
        if (index < 0) entries.add(entry);
        else entries.set(index, entry);
    }

    @ExceptionHandler(IOException.class)
    ResponseEntity<?> failedSave() {
        return Community.error(503, "保存失败，请检查数据目录后重试。");
    }
}
