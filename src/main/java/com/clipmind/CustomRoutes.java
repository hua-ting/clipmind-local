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
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api/community/learning-routes")
final class CustomRoutes {
    record Step(String kind, String id) {}
    record Route(String id, String owner, String title, String description, List<Step> steps,
                 boolean shared, int version, Instant updatedAt, boolean listed, String category) {
        Route {
            // Routes stored before the plaza have no category or listing flag.
            if (category == null) category = "其他";
            listed = shared && listed;
        }
    }
    record StepView(String kind, String id, boolean available, String title, String url) {}
    record View(String id, String owner, String title, String description, List<StepView> steps,
                boolean shared, int version, boolean editable, boolean saved, boolean listed, String category) {}
    record Template(String draftId, String username, String owner, String title, String description,
                    String category, List<StepView> steps, int skipped) {}
    record PlazaStep(String kind, String id, String title) {}
    record PlazaEntry(String id, String title, String description, String category, String owner,
                      int courseCount, boolean saved, boolean editable, int favoriteCount,
                      List<PlazaStep> availableSteps) {}

    private final ObjectMapper json;
    private final Recommendations recommendations;
    private final Path file;
    private final List<Route> routes;
    private final Path favoritesFile;
    private final Map<String, List<String>> favorites;

    private final CommunityStore store;

    CustomRoutes(ObjectMapper json, Recommendations recommendations,
                 String data) throws IOException {
        this(json, recommendations, data, new CommunityStore(json));
    }

    @Autowired
    CustomRoutes(ObjectMapper json, Recommendations recommendations,
                 @Value("${clipmind.data}") String data, CommunityStore store) throws IOException {
        this.store = store;
        this.json = json;
        this.recommendations = recommendations;
        file = Path.of(data).toAbsolutePath().resolveSibling("community-learning-routes.json");
        routes = new ArrayList<>(Arrays.asList(json.readValue(store.read(file), Route[].class)));
        favoritesFile = file.resolveSibling("community-route-favorites.json");
        favorites = json.readValue(store.read(favoritesFile), json.getTypeFactory().constructMapType(HashMap.class,
                json.getTypeFactory().constructType(String.class),
                json.getTypeFactory().constructCollectionType(ArrayList.class, String.class)));
    }

    @GetMapping
    synchronized ResponseEntity<?> list(HttpServletRequest request) {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "登录后可以管理自己的学习路线。");
        return ResponseEntity.ok().header("Cache-Control", "no-store")
            .body(routes.stream().filter(route -> username.equals(route.owner()))
                .sorted(Comparator.comparing(Route::updatedAt).reversed()).map(route -> view(route, username)).toList());
    }

    @GetMapping("/saved")
    synchronized ResponseEntity<?> saved(HttpServletRequest request) {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "登录后可以查看收藏路线。");
        return ResponseEntity.ok().header("Cache-Control", "no-store")
            .body(favorites.getOrDefault(username, List.of()).stream().map(this::find)
                .filter(route -> route != null && route.shared() && !route.owner().equals(username))
                .map(route -> view(route, username)).toList());
    }

    @PutMapping(value="/{id}/saved", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> saveFavorite(@PathVariable String id, @RequestBody JsonNode body,
                                                HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "登录后可以收藏路线。");
        if (!username.equals(body.path("username").asText())) return Community.error(409, "登录账号已变化。");
        JsonNode requested = body.path("saved");
        if (!requested.isBoolean()) return Community.error(400, "请选择收藏或取消收藏。");
        boolean saved = requested.asBoolean();
        Route route = find(id);
        if (saved) {
            if (route == null || (!route.shared() && !route.owner().equals(username)))
                return Community.error(404, "路线不存在或尚未分享。");
            if (route.owner().equals(username)) return Community.error(400, "自己创建的路线已在我的路线中。");
        }
        List<String> previous = favorites.getOrDefault(username, List.of());
        if (previous.contains(id) != saved) {
            List<String> next = new ArrayList<>(previous);
            if (saved) next.addFirst(id);
            else next.remove(id);
            Map<String, List<String>> updated = new HashMap<>(favorites);
            if (next.isEmpty()) updated.remove(username);
            else updated.put(username, next);
            store.write(favoritesFile, updated);
            if (next.isEmpty()) favorites.remove(username);
            else favorites.put(username, next);
        }
        if (route != null && route.listed()) {
            long count = favorites.values().stream().filter(ids -> ids.contains(id)).count();
            return ResponseEntity.ok(Map.of("saved", saved, "favoriteCount", count));
        }
        return ResponseEntity.ok(Map.of("saved", saved));
    }

    @GetMapping("/plaza")
    synchronized ResponseEntity<?> plaza(@RequestParam(defaultValue="") String q,
                                         @RequestParam(defaultValue="") String category,
                                         HttpServletRequest request) {
        if (q.length() > 80 || (!category.isEmpty() && !Recommendations.isCategory(category)))
            return Community.error(400, "请选择有效分类，搜索词最多 80 字。");
        String[] keywords = q.strip().toLowerCase(Locale.ROOT).split("(?U)\\s+");
        String username = CommunityAccounts.username(request);
        List<String> saved = favorites.getOrDefault(username, List.of());
        Map<String, Integer> counts = new HashMap<>();
        for (List<String> ids : favorites.values()) {
            for (String id : ids) counts.merge(id, 1, Integer::sum);
        }
        Map<String, String> titles = recommendations.publicTitles();
        return ResponseEntity.ok().header("Cache-Control", "no-store")
            .body(routes.stream()
                .filter(route -> route.shared() && route.listed())
                .filter(route -> category.isEmpty() || category.equals(route.category()))
                .filter(route -> q.isBlank() || matches(route, keywords))
                .sorted(Comparator.comparing(Route::updatedAt).reversed().thenComparing(Route::id))
                .map(route -> new PlazaEntry(route.id(), route.title(), route.description(), route.category(),
                    route.owner(), route.steps().size(), saved.contains(route.id()), route.owner().equals(username),
                    counts.getOrDefault(route.id(), 0), availableSteps(route, titles)))
                .toList());
    }

    private static List<PlazaStep> availableSteps(Route route, Map<String, String> titles) {
        List<PlazaStep> available = new ArrayList<>();
        for (Step step : route.steps()) {
            if ("course".equals(step.kind())) {
                available.add(new PlazaStep(step.kind(), step.id(), null));
            } else if (titles.containsKey(step.id())) {
                available.add(new PlazaStep(step.kind(), step.id(), titles.get(step.id())));
            }
        }
        return available;
    }

    private static boolean matches(Route route, String[] keywords) {
        String searchable = (route.title() + "\n" + route.description() + "\n" + route.owner() + "\n" + route.category())
            .toLowerCase(Locale.ROOT);
        return Arrays.stream(keywords).allMatch(searchable::contains);
    }

    @GetMapping("/{id}")
    synchronized ResponseEntity<?> read(@PathVariable String id, HttpServletRequest request) {
        Route route = find(id);
        String username = CommunityAccounts.username(request);
        if (route == null || (!route.shared() && !route.owner().equals(username)))
            return Community.error(404, "路线不存在或尚未分享。");
        return ResponseEntity.ok().header("Cache-Control", "no-store")
            .body(view(route, username));
    }

    @PostMapping(headers="X-ClipMind=local")
    synchronized ResponseEntity<?> create(@RequestBody JsonNode body, HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "登录后可以创建学习路线。");
        if (body.has("username") && !username.equals(text(body.path("username"))))
            return Community.error(409, "登录账号已变化，请重新确认学习计划。");
        return createRoute(body, UUID.randomUUID().toString(), username);
    }

    @GetMapping("/{id}/template")
    synchronized ResponseEntity<?> template(@PathVariable String id, HttpServletRequest request) {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "请先登录，再使用路线模板。");
        Route source = find(id);
        if (source == null || !source.shared()) return Community.error(404, "原路线不存在或已停止分享。");
        if (source.owner().equals(username)) return Community.error(400, "这是你创建的路线，可以直接编辑。");
        List<StepView> steps = view(source, username).steps().stream().filter(StepView::available).toList();
        if (steps.isEmpty()) return Community.error(409, "原路线暂无可用课程，暂时无法用作模板。");
        return ResponseEntity.ok().header("Cache-Control", "no-store")
            .body(new Template(UUID.randomUUID().toString(), username, source.owner(), source.title(),
                source.description(), source.category(), steps, source.steps().size() - steps.size()));
    }

    @PostMapping(value="/{id}/copies", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> copy(@PathVariable String id, @RequestBody JsonNode body,
                                        HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "请先登录，再保存路线副本。");
        if (!username.equals(text(body.path("username")))) return Community.error(409, "登录账号已变化，请重新打开模板。");
        String draftId = text(body.path("draftId"));
        if (draftId == null || !draftId.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"))
            return Community.error(400, "请重新打开路线模板。");
        // A retry of this draft resolves to the same copy, including after a restart.
        String key = username + "/" + id + "/" + draftId;
        String copyId = UUID.nameUUIDFromBytes(key.getBytes(StandardCharsets.UTF_8)).toString();
        Route previous = find(copyId);
        if (previous != null && previous.owner().equals(username)) return ResponseEntity.ok(view(previous, username));
        Route source = find(id);
        if (source == null || !source.shared()) return Community.error(404, "原路线不存在或已停止分享。");
        if (source.owner().equals(username)) return Community.error(400, "这是你创建的路线，可以直接编辑。");
        if (!body.path("shared").isBoolean() || body.path("shared").asBoolean() || body.path("listed").asBoolean())
            return Community.error(400, "副本首次保存时仅自己可见，保存后可在编辑页开启分享。");
        return createRoute(body, copyId, username);
    }

    private ResponseEntity<?> createRoute(JsonNode body, String id, String username) throws IOException {
        if (routes.size() >= 500 || routes.stream().filter(route -> username.equals(route.owner())).count() >= 30)
            return Community.error(409, "学习路线已达保存上限。");
        Route route = parse(body, id, username, null);
        if (route == null) return invalid();
        save(route, -1);
        return ResponseEntity.status(201).body(view(route, username));
    }

    @PutMapping(value="/{id}", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> update(@PathVariable String id, @RequestBody JsonNode body,
                                          HttpServletRequest request) throws IOException {
        String username = CommunityAccounts.username(request);
        if (username.isEmpty()) return Community.error(401, "请先登录。");
        Route current = find(id);
        if (current == null || (!current.shared() && !current.owner().equals(username)))
            return Community.error(404, "路线不存在或尚未分享。");
        if (!current.owner().equals(username)) return Community.error(403, "只有作者可以编辑路线。");
        JsonNode version = body.path("version");
        if (!version.isIntegralNumber() || !version.canConvertToInt() || version.intValue() != current.version())
            return Community.error(409, "路线已更新，请刷新后再编辑。");
        Route route = parse(body, id, username, current);
        if (route == null) return invalid();
        save(route, routes.indexOf(current));
        return ResponseEntity.ok(view(route, username));
    }

    private Route find(String id) {
        return routes.stream().filter(route -> route.id().equals(id)).findFirst().orElse(null);
    }

    private Route parse(JsonNode body, String id, String owner, Route current) {
        String title = text(body.path("title"));
        String description = text(body.path("description"));
        JsonNode shared = body.path("shared");
        JsonNode ordered = body.path("steps");
        JsonNode listing = body.path("listed");
        JsonNode selectedCategory = body.path("category");
        String category = current == null ? "其他" : current.category();
        if (!selectedCategory.isMissingNode()) category = text(selectedCategory);
        if (category == null || !Recommendations.isCategory(category)
            || (!listing.isMissingNode() && !listing.isBoolean())) return null;
        boolean listed = listing.isMissingNode() ? current != null && current.listed() : listing.asBoolean();
        if (title == null || title.isEmpty() || title.length() > 80 || description == null
            || description.length() > 400 || !shared.isBoolean() || !ordered.isArray()
            || ordered.isEmpty() || ordered.size() > 20) return null;

        List<Step> steps = new ArrayList<>();
        Set<Step> seen = new HashSet<>();
        for (JsonNode item : ordered) {
            Step step = new Step(text(item.path("kind")), text(item.path("id")));
            if (step.kind() == null || step.id() == null || !seen.add(step)) return null;
            boolean retained = current != null && current.steps().contains(step);
            boolean valid = switch (step.kind()) {
                case "course" -> Community.isBuiltInCourse(step.id());
                case "recommendation" -> retained || recommendations.publicEntry(step.id()) != null;
                default -> false;
            };
            if (!valid) return null;
            steps.add(step);
        }
        int version = current == null ? 1 : current.version() + 1;
        return new Route(id, owner, title, description, List.copyOf(steps), shared.asBoolean(),
            version, Instant.now(), listed, category);
    }

    private View view(Route route, String username) {
        boolean editable = route.owner().equals(username);
        List<StepView> steps = route.steps().stream().map(step -> {
            if ("course".equals(step.kind())) {
                return new StepView(step.kind(), step.id(), true, null, null);
            }
            Recommendations.Entry entry = recommendations.publicEntry(step.id());
            return entry == null
                ? new StepView(step.kind(), editable ? step.id() : null, false, null, null)
                : new StepView(step.kind(), entry.id(), true, entry.title(), entry.url());
        }).toList();
        return new View(route.id(), route.owner(), route.title(), route.description(), steps,
            route.shared(), route.version(), editable,
            route.shared() && favorites.getOrDefault(username, List.of()).contains(route.id()),
            route.listed(), route.category());
    }

    private static String text(JsonNode node) {
        return node.isTextual() ? node.asText().strip() : null;
    }

    private void save(Route route, int index) throws IOException {
        List<Route> next = new ArrayList<>(routes);
        if (index < 0) next.add(route);
        else next.set(index, route);
        store.write(file, next);
        if (index < 0) routes.add(route);
        else routes.set(index, route);
    }

    private static ResponseEntity<?> invalid() {
        return Community.error(400, "请填写路线名称，按顺序选择 1 至 20 门不同的可用课程。");
    }

    @ExceptionHandler(IOException.class)
    ResponseEntity<?> failedSave() {
        return Community.error(503, "保存失败，请检查数据目录后重试。");
    }
}
