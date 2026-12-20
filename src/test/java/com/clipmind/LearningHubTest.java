package com.clipmind;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpServletRequest;

import java.io.IOException;
import java.nio.file.Path;
import java.util.Base64;

import static org.junit.jupiter.api.Assertions.*;

class LearningHubTest {
    @TempDir Path dir;
    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private Recommendations catalog;
    private LearningHub hub;
    private final MockHttpServletRequest alice = user("alice");
    private final MockHttpServletRequest bob = user("bob");
    private final MockHttpServletRequest guest = new MockHttpServletRequest();
    private final MockHttpServletRequest mod = user("moderator");

    private static MockHttpServletRequest user(String name) {
        var request = new MockHttpServletRequest();
        request.getSession().setAttribute("communityAccount", name);
        return request;
    }

    @BeforeEach void open() throws IOException {
        String data = dir.resolve("library").toString();
        catalog = new Recommendations(json, data);
        hub = new LearningHub(json, catalog, data, "moderator");
    }

    private ObjectNode by(String name) {
        return json.createObjectNode().put("username",name);
    }

    private ObjectNode pack() {
        var body = by("alice").put("course","photo").put("confirmed",true).put("publish",true);
        var material = body.putObject("content").put("title","窗边构图").put("summary","要点");
        material.putArray("chapters").addObject().put("name","侧光").put("note","练习")
            .put("quiz","放在哪里").put("solution","窗边").put("card","光线").put("answer","侧光");
        body.set("draft",material.deepCopy().put("summary","仅作者可读"));
        return body;
    }

    private String post(String action, ObjectNode body, MockHttpServletRequest who) throws IOException {
        var response = hub.change(action,body,who);
        assertEquals(200,response.getStatusCode().value());
        return ((JsonNode) response.getBody()).path("id").asText();
    }

    private JsonNode data(MockHttpServletRequest who) {
        return (JsonNode)hub.hub(who).getBody();
    }

    @Test void ratingsAndCorrectionsStayWithTheReviewedVersion() throws IOException {
        String id = post("save",pack(),alice);
        var rate = by("bob").put("id",id).put("version",1)
            .put("clarity",4).put("accuracy",2).put("practice",3);
        post("rate",rate,bob);
        post("rate",rate.put("clarity",5),bob);
        post("rate",rate.deepCopy().put("username","moderator").put("clarity",4),mod);
        assertThrows(IllegalArgumentException.class,()->post("rate",rate.deepCopy().put("clarity",6),bob));
        assertThrows(IllegalArgumentException.class,()->post("rate",rate.deepCopy().put("username","alice"),alice));
        open();
        var view = data(guest).path("packs").get(0);
        assertEquals(2,view.at("/quality/count").asInt());
        assertEquals(4.5,view.at("/quality/clarity").asDouble());
        assertFalse(view.has("myRating") || view.has("ratings") || view.toString().contains("bob"));
        post("rate",rate.deepCopy().put("remove",true),bob);
        assertEquals(1,data(guest).at("/packs/0/quality/count").asInt());
        var suggestion = by("bob").put("id",id).put("kind","补充").put("text","私下说明").put("signed",true);
        post("suggest",suggestion,bob);
        var next = pack().put("id",id).put("revision",1);
        var picked = next.putArray("accept").addObject().put("name","bob");
        picked.put("at",data(alice).at("/packs/0/suggestions/bob/at").asLong());
        post("suggest",suggestion.put("signed",false),bob);
        assertThrows(IllegalArgumentException.class,()->post("save",next,alice));
        picked.put("at",data(bob).at("/packs/0/mySuggestion/at").asLong());
        post("save",next,alice);
        open();
        var published = data(guest).at("/packs/0");
        assertEquals(0,published.at("/quality/count").asInt());
        assertEquals("补充",published.at("/content/contributions/0/kind").asText());
        assertFalse(published.toString().contains("bob") || published.toString().contains("私下说明"));
        assertEquals(2,data(bob).at("/packs/0/mySuggestion/accepted").asInt());
        assertThrows(IllegalArgumentException.class,()->post("rate",rate,bob));
        assertThrows(IllegalArgumentException.class,()->post("save",next.put("revision",2),alice));
    }

    @Test void courseGuideSurvivesWithdrawalAndCanOnlyBeRevisedByContributor() throws IOException {
        var body = by("alice").put("title","拍摄").put("creator","老师").put("category","摄影剪辑")
            .put("reason","光影案例").put("url","https://example.com/photo").put("confirmedFree",true);
        var source = (Recommendations.View)catalog.publish(body,alice).getBody();
        var update = by("alice");
        var guide = update.putObject("guide").put("difficulty","入门").put("audience","新手").put("advice","先看第二节");
        String id = source.id();
        assertEquals(403,catalog.visibility(id,update,bob).getStatusCode().value());
        assertEquals(200,catalog.visibility(id,update,alice).getStatusCode().value());
        guide.put("difficulty","无效");
        assertEquals(400,catalog.visibility(id,update,alice).getStatusCode().value());
        catalog.visibility(id,by("alice").put("withdrawn",true),alice);
        assertThrows(IllegalArgumentException.class,()->post("work",by("bob").put("title","作品")
            .put("text","课堂记录").put("course","external-"+id),bob));
        open();
        assertNull(catalog.publicEntry(id));
        catalog.visibility(id,by("alice").put("withdrawn",false),alice);
        assertEquals("先看第二节",catalog.publicEntry(id).advice());
        assertEquals("入门",catalog.publicEntry(id).difficulty());
    }

    @Test void draftPublicationAndHistoricalVisibility() throws IOException {
        var pack = pack().put("publish",false);
        String id = post("save",pack,alice);
        assertTrue(data(guest).path("packs").isEmpty());
        assertEquals(404,hub.history(id,bob).getStatusCode().value());
        pack.put("id",id).put("revision",1).put("publish",true);
        post("save",pack,alice);
        assertFalse(data(guest).toString().contains("仅作者可读"));
        assertTrue(data(alice).toString().contains("仅作者可读"));
        assertThrows(IllegalArgumentException.class,()->hub.change("save",pack,alice));
        pack.put("revision",2);
        ((ObjectNode)pack.get("content")).put("summary","修订版");
        post("save",pack,alice);
        open();
        var history = (JsonNode)hub.history(id,bob).getBody();
        assertEquals(2,history.size());
        assertEquals("要点",history.path(0).path("summary").asText());
        assertEquals("修订版",history.path(1).path("summary").asText());
        assertEquals(409,hub.change("withdraw",by("bob").put("id",id),alice).getStatusCode().value());
        assertThrows(IllegalArgumentException.class,()->hub.change("withdraw",by("bob").put("id",id),bob));
        post("withdraw",by("alice").put("id",id),alice);
        assertTrue(data(guest).path("packs").isEmpty());
        assertEquals(404,hub.history(id,bob).getStatusCode().value());
        assertEquals(200,hub.history(id,alice).getStatusCode().value());
        assertEquals(404,hub.history(id,mod).getStatusCode().value());
    }

    @Test void selectionIsPrivateAndAppliedByServerOnEveryPublication() throws IOException {
        var body = pack();
        var selection = body.putObject("selection");
        selection.putArray("skip").add(1);
        selection.putArray("hidden").add("card");
        var draft = (ObjectNode)body.get("draft");
        draft.put("summary","公开要点");
        ((ArrayNode)draft.get("chapters")).addObject().put("name","隐藏章").put("note","保密");
        String id = post("save",body,alice);
        open();
        var mine = data(alice).path("packs").get(0);
        assertEquals(selection,mine.get("selection"));
        assertEquals(2,mine.path("draft").path("chapters").size());
        var entry = data(guest).path("packs").get(0);
        assertFalse(entry.has("selection"));
        assertEquals("公开要点",entry.path("content").path("summary").asText());
        assertEquals(1,entry.path("content").path("chapters").size());
        body.remove("selection");
        post("save",body.put("id",id).put("revision",1),alice);
        var history = (JsonNode)hub.history(id,bob).getBody();
        assertEquals(2,history.size());
        for (var version : history) {
            assertFalse(version.toString().contains("保密"));
            var chapter = version.path("chapters").get(0);
            assertEquals("",chapter.path("card").asText());
            assertEquals("",chapter.path("answer").asText());
            assertEquals("窗边",chapter.path("solution").asText());
        }
        body.set("selection",selection);
        selection.putArray("skip").add(5);
        assertThrows(IllegalArgumentException.class,()->hub.change("save",body.put("revision",2),alice));
    }

    @Test void copiesKeepServerVerifiedCredit() throws IOException {
        String id = post("save",pack(),alice);
        var copy = pack().put("username","bob").put("copyOf",id).put("sourceVersion",2);
        assertThrows(IllegalArgumentException.class,()->hub.change("save",copy,bob));
        String newId = post("save",copy.put("sourceVersion",1),bob);
        post("withdraw",by("alice").put("id",id),alice);
        assertThrows(IllegalArgumentException.class,()->hub.change("save",copy,bob));
        var published = data(guest).path("packs").get(0);
        assertEquals(newId,published.path("id").asText());
        assertEquals("alice",published.path("credit").path("owner").asText());
        assertEquals(1,published.path("credit").path("version").asInt());
        assertEquals(id,published.path("credit").path("id").asText());
    }

    @Test void plansAndReadMarkersAreAccountSpecific() throws IOException {
        var prefs = by("alice").put("goal","学会构图").put("minutes",15).put("weeks",4)
            .put("category","摄影剪辑").put("level","零基础").put("format","视频").put("start","2026-12-17");
        post("prefs",prefs,alice);
        post("seen",by("alice"),alice);
        assertThrows(IllegalArgumentException.class,()->hub.change("prefs",prefs.put("minutes",0),alice));
        open();
        var personal = data(user("alice")).path("me");
        assertEquals(15,personal.path("prefs").path("minutes").asInt());
        assertTrue(personal.path("seen").asLong()>0);
        assertFalse(data(bob).path("me").has("prefs"));
        assertFalse(data(guest).path("me").has("seen"));
    }

    @Test void framesOnlyGoIntoLocalPackRequests() throws InterruptedException {
        Study study = new Study(json);
        var local = study.payload("资料","local",false,true,"aW1n");
        assertEquals("aW1n",local.at("/messages/1/images/0").asText());
        assertEquals(8,local.at("/format/required").size());
        var cloud = study.payload("资料","deepseek-flash",true,true,"aW1n");
        assertFalse(cloud.at("/messages/1").has("images"));
        var body = json.createObjectNode().put("text","资料").put("pack",true).put("image","aW1n")
            .put("model","deepseek-flash").put("provider","deepseek").put("confirmed",true);
        assertEquals(400,study.notes(body,"test-key").getStatusCode().value());
        assertEquals(400,study.notes(body.put("provider","ollama").put("pack",false),"").getStatusCode().value());
    }

    @Test void communityActionsAreScopedAndModerated() throws IOException {
        var id = post("save",pack(),alice);
        var action = by("bob").put("id",id).put("active",true).put("text","需要检查").put("value",1);
        for(String op : new String[]{"joined","saved","vote","vote","suggest","report"})post(op,action,bob);
        var entry = data(guest).path("packs").get(0);
        assertEquals(1,entry.path("helpful").asInt());
        assertEquals(1,entry.path("uses").asInt());
        assertFalse(entry.has("reports") || entry.has("suggestions") || entry.path("joined").asBoolean());
        assertTrue(data(alice).path("packs").get(0).has("suggestions"));
        assertTrue(data(mod).path("packs").get(0).has("reports"));
        assertEquals(403,hub.change("moderate",action,bob).getStatusCode().value());
        post("moderate",action.put("username","moderator"),mod);
        assertTrue(data(bob).path("packs").isEmpty());
        post("moderate",action.put("active",false),mod);
        assertTrue(data(bob).path("packs").get(0).path("saved").asBoolean());
        post("follow",by("bob").put("id","alice").put("active",true),bob);
        assertTrue(data(bob).path("me").path("following").has("alice"));
    }

    @Test void reviewAndStudyDataSurviveReloginWithoutCrossingAccounts() throws IOException {
        var id = post("save",pack(),alice);
        var key = "pack/"+id+"/1/0";
        var body = by("bob").put("day","2026-12-15").put("key",key).put("type","review");
        assertThrows(IllegalArgumentException.class,()->hub.change("event",body,bob));
        post("joined",by("bob").put("id",id).put("active",true),bob);
        for (String type : new String[]{"lesson","quiz","review","time"})
            post("event",body.put("type",type).put("seconds",15),bob);
        open();
        var me = data(user("bob")).path("me");
        assertTrue(me.path("wrong").has(key));
        assertTrue(me.path("deck").path(key).path("due").asLong()>System.currentTimeMillis());
        assertEquals(15,me.path("days").path("2026-12-15").path("seconds").asInt());
        assertFalse(data(alice).path("me").has("deck"));
        post("event",body.put("type","quiz").put("right",true),bob);
        assertFalse(data(bob).path("me").path("wrong").has(key));
        assertEquals(401,hub.change("event",body,guest).getStatusCode().value());
    }

    @Test void externalSourceWithdrawalHidesPackAndHistory() throws IOException {
        var body=json.readTree("""
            {"title":"手机摄影","creator":"老师","category":"摄影剪辑","reason":"光影案例",
             "url":"https://example.com/photo","confirmedFree":true}
            """);
        var entry = (Recommendations.View)catalog.publish(body,alice).getBody();
        String id = post("save",pack().put("course","external-"+entry.id()),alice);
        assertEquals(1,data(guest).path("packs").size());
        catalog.visibility(entry.id(),by("alice").put("withdrawn",true),alice);
        assertTrue(data(guest).path("packs").isEmpty());
        assertEquals(404,hub.history(id,bob).getStatusCode().value());
        assertEquals(1,data(alice).path("packs").size());
    }

    @Test void assignmentRequiresValidCourseAndSeparateGalleryConsent() throws IOException {
        var body = by("bob").put("title","练习").put("text","第一次作业").put("course","unknown");
        assertThrows(IllegalArgumentException.class,()->hub.change("work",body,bob));
        var id = post("work",body.put("course","photo"),bob);
        var settings = by("bob").put("id",id).put("published",true);
        post("work",settings,bob);
        assertEquals("[]",hub.gallery().getBody().toString());
        post("work",settings.put("gallery",true),bob);
        assertTrue(hub.gallery().getBody().toString().contains("photo"));
        post("work",settings.put("published",false),bob);
        assertEquals("[]",hub.gallery().getBody().toString());
        post("work",settings.put("published",true),bob);
        assertEquals("[]",hub.gallery().getBody().toString());
    }

    @Test void profilesAndArtworkArePrivateUntilIndividuallyPublished() throws IOException {
        var account = by("bob").put("bio","学习记录");
        post("profile",account,bob);
        var work = by("bob").put("title","摄影").put("text","拍摄过程").put("mime","image/png")
            .put("media",Base64.getEncoder().encodeToString(new byte[]{-119,80,78,71,13,10,26,10}));
        var mismatch = work.deepCopy().put("mime","audio/wav");
        assertThrows(IllegalArgumentException.class,()->hub.change("work",mismatch,bob));
        assertFalse(data(bob).path("me").has("works"));
        var id = post("work",work,bob);
        assertEquals(404,hub.media("bob",id,guest).getStatusCode().value());
        assertFalse(hub.profile("bob",guest).getBody().toString().contains("学习记录"));
        post("profile",account.put("published",true),bob);
        assertTrue(hub.profile("bob",guest).getBody().toString().contains("学习记录"));
        assertFalse(hub.profile("bob",guest).getBody().toString().contains("拍摄过程"));
        post("work",by("bob").put("id",id).put("published",true),bob);
        assertEquals(200,hub.media("bob",id,guest).getStatusCode().value());
        post("work",by("bob").put("id",id).put("remove",true),bob);
        assertEquals(404,hub.media("bob",id,bob).getStatusCode().value());
    }
}
