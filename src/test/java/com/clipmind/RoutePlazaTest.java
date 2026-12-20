package com.clipmind;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpServletRequest;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class RoutePlazaTest {
    @TempDir Path dir;
    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private final MockHttpServletRequest author = signedIn("alice");
    private final MockHttpServletRequest guest = new MockHttpServletRequest();

    private static MockHttpServletRequest signedIn(String name) {
        var request = new MockHttpServletRequest();
        request.getSession().setAttribute("communityAccount", name);
        return request;
    }

    private CustomRoutes openRoutes() throws IOException {
        String data = dir.resolve("library").toString();
        return new CustomRoutes(json, new Recommendations(json, data), data);
    }

    private ObjectNode draft() throws IOException {
        return (ObjectNode) json.readTree("""
            {"title":"手机摄影","description":"Night portraits","steps":[{"kind":"course","id":"photo"}],
             "shared":true,"category":"摄影剪辑","listed":true}
            """);
    }

    @Test void linkSharingAloneNeverPublishesOldRoutes() throws IOException {
        var legacy = draft();
        legacy.remove(List.of("category", "listed"));
        legacy.put("owner", "alice").put("id", "old").put("version", 1).put("updatedAt", "2026-01-01T00:00:00Z");
        Files.writeString(dir.resolve("community-learning-routes.json"), json.writeValueAsString(List.of(legacy)));
        var routes = openRoutes();
        assertEquals(List.of(), routes.plaza("", "", guest).getBody());
        var direct = (CustomRoutes.View) routes.read("old", guest).getBody();
        assertTrue(direct.shared());
        assertFalse(direct.listed());
        assertEquals("其他", direct.category());
        var publish = draft().put("version", 1);
        assertEquals(403, routes.update("old", publish, signedIn("bob")).getStatusCode().value());
        assertEquals(200, routes.update("old", publish, author).getStatusCode().value());
        assertFalse(((List<?>) openRoutes().plaza("", "", guest).getBody()).isEmpty());
    }

    @Test void searchCombinesCategoryAndAllKeywordsWithAccountSpecificFavorites() throws IOException {
        var routes = openRoutes();
        var published = (CustomRoutes.View) routes.create(draft(), author).getBody();
        var bob = signedIn("bob");
        var save = json.createObjectNode().put("username", "bob").put("saved", true);
        assertEquals(200, routes.saveFavorite(published.id(), save, bob).getStatusCode().value());
        var reloaded = openRoutes();
        var expected = new CustomRoutes.PlazaEntry(published.id(), "手机摄影", "Night portraits",
            "摄影剪辑", "alice", 1, true, false, 1,
            List.of(new CustomRoutes.PlazaStep("course", "photo", null)));
        assertEquals(List.of(expected), reloaded.plaza("手机　NIGHT alice", "摄影剪辑", signedIn("bob")).getBody());
        assertEquals(List.of(), reloaded.plaza("手机", "语言学习", guest).getBody());
        assertEquals(List.of(), reloaded.plaza("手机 旅行", "", guest).getBody());
        var results = (List<?>) reloaded.plaza("", "", guest).getBody();
        assertFalse(((CustomRoutes.PlazaEntry) results.getFirst()).saved());
        assertEquals(400, reloaded.plaza("", "无效分类", guest).getStatusCode().value());
    }

    private CustomRoutes.PlazaEntry onlyEntry(CustomRoutes routes) {
        var results = (List<?>) routes.plaza("", "", guest).getBody();
        assertEquals(1, results.size());
        return (CustomRoutes.PlazaEntry) results.getFirst();
    }

    @Test void favoriteCountTracksDistinctAccountsAndRespectsVisibility() throws IOException {
        var routes = openRoutes();
        var published = (CustomRoutes.View) routes.create(draft(), author).getBody();
        String id = published.id();
        assertEquals(0, onlyEntry(routes).favoriteCount());
        var bob = signedIn("bob");
        var save = json.createObjectNode().put("username", "bob").put("saved", true);
        routes.saveFavorite(id, save, bob);
        var repeat = routes.saveFavorite(id, save, bob);
        assertEquals(1, json.valueToTree(repeat.getBody()).path("favoriteCount").asInt());
        routes.saveFavorite(id, save.put("username", "carol"), signedIn("carol"));
        assertEquals(2, onlyEntry(openRoutes()).favoriteCount());
        routes.saveFavorite(id, save.put("username", "bob").put("saved", false), bob);
        assertEquals(1, onlyEntry(routes).favoriteCount());
        routes.update(id, draft().put("version", 1).put("listed", false), author);
        assertEquals(List.of(), routes.plaza("", "", guest).getBody());
        var unlisted = routes.saveFavorite(id, save.put("saved", true), bob);
        assertFalse(json.valueToTree(unlisted.getBody()).has("favoriteCount"));
        routes.update(id, draft().put("version", 2), author);
        assertEquals(2, onlyEntry(routes).favoriteCount());
    }

    @Test void previewKeepsCourseOrderAndOmitsWithdrawnRecommendations() throws IOException {
        String data = dir.resolve("library").toString();
        var catalog = new Recommendations(json, data);
        var routes = new CustomRoutes(json, catalog, data);
        var body = json.readTree("""
            {"title":"夜景构图","creator":"老师","category":"摄影剪辑","reason":"入门示例",
             "url":"https://example.com/night","confirmedFree":true}
            """);
        var recommendation = (Recommendations.View) catalog.publish(body, author).getBody();
        var draft = draft();
        var steps = draft.putArray("steps");
        steps.addObject().put("kind", "recommendation").put("id", recommendation.id());
        steps.addObject().put("kind", "course").put("id", "photo");
        var published = (CustomRoutes.View) routes.create(draft, author).getBody();
        var photo = new CustomRoutes.PlazaStep("course", "photo", null);
        var preview = List.of(new CustomRoutes.PlazaStep("recommendation", recommendation.id(), "夜景构图"), photo);
        assertEquals(preview, onlyEntry(routes).availableSteps());
        assertFalse(json.writeValueAsString(onlyEntry(routes)).contains("example.com"));
        var visibility = json.createObjectNode().put("withdrawn", true);
        catalog.visibility(recommendation.id(), visibility, author);
        assertEquals(2, onlyEntry(routes).courseCount());
        assertEquals(List.of(photo), onlyEntry(routes).availableSteps());
        steps.remove(1);
        routes.update(published.id(), draft.put("version", 1), author);
        assertTrue(onlyEntry(routes).availableSteps().isEmpty());
        catalog.visibility(recommendation.id(), visibility.put("withdrawn", false), author);
        assertEquals(List.of(preview.getFirst()), onlyEntry(routes).availableSteps());
    }

    @Test void unlistingKeepsLinksButDisablingSharingRevokesAccess() throws IOException {
        var routes = openRoutes();
        var published = (CustomRoutes.View) routes.create(draft(), author).getBody();
        String id = published.id();
        var unlisted = draft().put("listed", false).put("version", 1);
        assertEquals(200, routes.update(id, unlisted, author).getStatusCode().value());
        assertEquals(List.of(), routes.plaza("", "", guest).getBody());
        assertEquals(200, routes.read(id, guest).getStatusCode().value());
        var closed = draft().put("shared", false).put("version", 2);
        var updated = (CustomRoutes.View) routes.update(id, closed, author).getBody();
        assertFalse(updated.listed());
        assertEquals(List.of(), routes.plaza("", "", guest).getBody());
        assertEquals(404, routes.read(id, guest).getStatusCode().value());
    }

    private ObjectNode copyBody(CustomRoutes.Template template) {
        var body = json.createObjectNode().put("username", template.username())
            .put("draftId", template.draftId()).put("title", "周末练习")
            .put("category", template.category()).put("description", template.description())
            .put("shared", false).put("listed", false);
        body.set("steps", json.valueToTree(template.steps()));
        return body;
    }

    @Test void copiesAreIndependentPrivateAndRetrySafe() throws IOException {
        var routes = openRoutes();
        var bob = signedIn("bob");
        var source = (CustomRoutes.View) routes.create(draft().put("listed", false), author).getBody();
        var template = (CustomRoutes.Template) routes.template(source.id(), bob).getBody();
        assertEquals(List.of(), routes.list(bob).getBody());
        assertEquals("alice", template.owner());
        assertEquals(0, template.skipped());
        var body = copyBody(template);
        var steps = body.putArray("steps");
        steps.addObject().put("kind", "course").put("id", "cut");
        steps.addObject().put("kind", "course").put("id", "photo");
        var created = routes.copy(source.id(), body, bob);
        assertEquals(201, created.getStatusCode().value());
        var copy = (CustomRoutes.View) created.getBody();
        assertNotEquals(source.id(), copy.id());
        assertEquals("bob", copy.owner());
        assertTrue(copy.editable());
        assertFalse(copy.shared() || copy.listed() || copy.saved());
        assertEquals(List.of("cut", "photo"), copy.steps().stream().map(CustomRoutes.StepView::id).toList());
        assertEquals(source, routes.read(source.id(), author).getBody());
        assertEquals(404, routes.read(copy.id(), author).getStatusCode().value());
        assertEquals(List.of(), routes.saved(bob).getBody());
        assertEquals(List.of(), routes.plaza("", "", guest).getBody());
        routes.update(source.id(), draft().put("version", 1).put("shared", false), author);
        var reloaded = openRoutes();
        assertEquals(copy, reloaded.read(copy.id(), bob).getBody());
        assertEquals(copy, reloaded.copy(source.id(), body, bob).getBody());
        assertEquals(List.of(copy), reloaded.list(bob).getBody());
    }

    @Test void savingTemplateRechecksVisibilityAccountAndPrivacy() throws IOException {
        var routes = openRoutes();
        var bob = signedIn("bob");
        var source = (CustomRoutes.View) routes.create(draft(), author).getBody();
        String id = source.id();
        assertEquals(401, routes.template(id, guest).getStatusCode().value());
        assertEquals(400, routes.template(id, author).getStatusCode().value());
        var template = (CustomRoutes.Template) routes.template(id, bob).getBody();
        var body = copyBody(template);
        assertEquals(401, routes.copy(id, body, guest).getStatusCode().value());
        assertEquals(409, routes.copy(id, body, signedIn("carol")).getStatusCode().value());
        assertEquals(400, routes.copy(id, body.deepCopy().put("shared", true), bob).getStatusCode().value());
        assertEquals(400, routes.copy(id, body.deepCopy().put("listed", true), bob).getStatusCode().value());
        assertEquals(400, routes.copy(id, body.deepCopy().put("draftId", "bad"), bob).getStatusCode().value());
        routes.update(id, draft().put("shared", false).put("version", 1), author);
        assertEquals(404, routes.template(id, bob).getStatusCode().value());
        assertEquals(404, routes.copy(id, body, bob).getStatusCode().value());
        assertEquals(List.of(), routes.list(bob).getBody());
    }

    @Test void templatesSkipWithdrawalsAndRevalidateCoursesBeforeSaving() throws IOException {
        String data = dir.resolve("library").toString();
        var catalog = new Recommendations(json, data);
        var routes = new CustomRoutes(json, catalog, data);
        var bob = signedIn("bob");
        var body = json.readTree("""
            {"title":"摄影入门","creator":"老师","category":"摄影剪辑","reason":"构图",
             "url":"https://example.com/photo","confirmedFree":true}
            """);
        var rec = (Recommendations.View) catalog.publish(body, author).getBody();
        var source = draft();
        var steps = source.putArray("steps");
        steps.addObject().put("kind", "recommendation").put("id", rec.id());
        steps.addObject().put("kind", "course").put("id", "photo");
        String id = ((CustomRoutes.View) routes.create(source, author).getBody()).id();
        var before = (CustomRoutes.Template) routes.template(id, bob).getBody();
        assertEquals(List.of(rec.id(), "photo"), before.steps().stream().map(CustomRoutes.StepView::id).toList());
        catalog.visibility(rec.id(), json.createObjectNode().put("withdrawn", true), author);
        assertEquals(400, routes.copy(id, copyBody(before), bob).getStatusCode().value());
        var after = (CustomRoutes.Template) routes.template(id, bob).getBody();
        assertEquals(1, after.skipped());
        assertEquals(List.of("photo"), after.steps().stream().map(CustomRoutes.StepView::id).toList());
        assertFalse(json.writeValueAsString(after).contains(rec.id()));
        assertEquals(201, routes.copy(id, copyBody(after), bob).getStatusCode().value());
        steps.remove(1);
        routes.update(id, source.put("version", 1), author);
        assertEquals(409, routes.template(id, bob).getStatusCode().value());
    }
}
