package com.clipmind;

import com.clipmind.storage.CommunityStore;
import org.springframework.beans.factory.annotation.Autowired;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** Account and community data. Never serialize the backing store as a public response. */
@RestController
@RequestMapping("/api/community/hub")
final class LearningHub {
    private final ObjectMapper json;
    private final Recommendations catalog;
    @Autowired private Governance governance;
    private final String moderator;
    private final Path file;
    private ObjectNode state;
    private static final Set<String> BINARY = Set.of("image/jpeg","image/png","image/webp",
        "audio/mpeg","audio/mp4","audio/wav","audio/webm","audio/ogg");

    private final CommunityStore store;

    LearningHub(ObjectMapper json, Recommendations catalog, String data,
                String moderator) throws IOException {
        this(json, catalog, data, moderator, new CommunityStore(json));
    }

    @Autowired
    LearningHub(ObjectMapper json, Recommendations catalog, @Value("${clipmind.data}") String data,
                @Value("${clipmind.moderator:}") String moderator, CommunityStore store) throws IOException {
        this.store = store;
        this.json = json;
        this.catalog = catalog;
        this.moderator = moderator;
        file = Path.of(data).toAbsolutePath().resolveSibling("community-learning-hub.json");
        state = json.readValue(store.read(file), ObjectNode.class);
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new IllegalArgumentException(message);
    }

    private static String str(JsonNode n, String field, int max, boolean required) {
        JsonNode value = n.path(field);
        String text = value.isTextual() ? value.asText().strip() : "";
        require((!required || !text.isBlank()) && text.length() <= max, "请检查必填项和文字长度。");
        return text;
    }

    private static int number(JsonNode n, String key, int min, int max) {
        JsonNode v = n.path(key);
        require(v.isIntegralNumber() && v.canConvertToInt() && v.intValue() >= min && v.intValue() <= max, "数值超出范围。");
        return v.intValue();
    }

    private ObjectNode child(ObjectNode obj, String key) {
        if (!obj.has(key)) return obj.putObject(key);
        return (ObjectNode) obj.get(key);
    }

    private boolean validCourse(String course) {
        return Community.isBuiltInCourse(course) || (course.startsWith("external-")
            && catalog.publicEntry(course.substring(9)) != null);
    }

    private boolean visible(JsonNode p) {
        return p.path("published").asBoolean() && !p.path("blocked").asBoolean()
            && validCourse(p.path("course").asText());
    }

    private boolean isModerator(String user) {
        return governance!=null ? governance.moderator(user) : !user.isEmpty() && user.equals(moderator);
    }

    private boolean canRead(JsonNode p, String user) {
        return visible(p) || user.equals(p.path("owner").asText()) ||
            (isModerator(user) && (p.path("reports").size()>0 || p.path("blocked").asBoolean()));
    }

    private static ResponseEntity<?> ok(Object data) {
        return ResponseEntity.ok().header("Cache-Control","no-store").body(data);
    }

    private static final class Counts {
        int helpful, unhelpful, saves, joined;
    }

    private ObjectNode packView(String id, JsonNode p, String user, JsonNode me, Counts counts) {
        boolean own = user.equals(p.path("owner").asText());
        boolean live = visible(p);
        boolean mod = isModerator(user);
        ObjectNode v = json.createObjectNode().put("id",id).put("owner",p.path("owner").asText())
            .put("course",p.path("course").asText()).put("own",own).put("live",live)
            .put("version",p.path("versions").size()).put("updated",p.path("updated").asLong())
            .put("saved",me.path("saved").has(id)).put("joined",me.path("joined").has(id))
            .put("vote",me.path("votes").path(id).asInt());
        if (live || own || mod) v.set("content",p.path("versions").path(v.path("version").asInt()-1));
        if (own) {
            v.set("draft",p.get("draft"));
            if (p.has("selection")) v.set("selection",p.get("selection"));
            v.put("revision",p.path("revision").asInt());
            v.set("suggestions",p.get("suggestions"));
            v.put("published",p.path("published").asBoolean());
        }
        if (p.has("credit")) v.set("credit",p.get("credit"));
        v.put("reusable",p.path("reusable").size());
        v.put("reuseCount",p.path("reuseCount").asLong());
        if (live) {
            JsonNode ratings = p.path("ratings");
            ObjectNode quality = v.putObject("quality").put("count",ratings.size());
            for (String field : DIMENSIONS) {
                long sum = 0;
                for (JsonNode rating : ratings) sum += rating.path(field).asInt();
                if (!ratings.isEmpty()) quality.put(field, Math.round(10.0 * sum / ratings.size()) / 10.0);
            }
            if (ratings.has(user)) v.set("myRating",ratings.get(user));
            if (p.path("suggestions").has(user)) v.set("mySuggestion",p.path("suggestions").get(user));
        }
        if (own || mod) v.put("blocked",p.path("blocked").asBoolean());
        if (mod) v.set("reports",p.get("reports"));
        return v.put("helpful",counts.helpful).put("unhelpful",counts.unhelpful)
                .put("saves",counts.saves).put("uses",counts.joined);
    }

    // Walk recorded interactions once, not the cartesian product of accounts and packs.
    private Map<String,Counts> engagement() {
        var result=new java.util.HashMap<String,Counts>();
        for(JsonNode person:state.path("people")) {
            person.path("votes").fields().forEachRemaining(v -> {
                Counts counts=result.computeIfAbsent(v.getKey(),k->new Counts());
                if(v.getValue().asInt()==1) counts.helpful++;
                if(v.getValue().asInt()==-1) counts.unhelpful++;
            });
            person.path("saved").fieldNames().forEachRemaining(id->result.computeIfAbsent(id,k->new Counts()).saves++);
            person.path("joined").fieldNames().forEachRemaining(id->result.computeIfAbsent(id,k->new Counts()).joined++);
        }
        return result;
    }

    synchronized JsonNode insights(Map<String,CommunityAccounts.Enrollment> signups, JsonNode config) {
        return json.valueToTree(LearningMetrics.aggregate(signups,state.path("people"),System.currentTimeMillis(),
            config.path("run").asLong(),config.path("stopped").asLong()));
    }

    @Autowired private CommunityAccounts accountRegistry;

    synchronized ObjectNode analytics() {
        var output=json.createObjectNode();
        var daily=output.putObject("daily");
        LocalDate today=LocalDate.now();
        for(int i=6;i>=0;i--)daily.put(today.minusDays(i).toString(),0);
        var totals=output.putObject("stats");
        var models=output.putObject("models");
        for(JsonNode person:state.path("people")){
            daily.fieldNames().forEachRemaining(day->{
                if(!person.path("days").path(day).isEmpty())daily.put(day,daily.path(day).asInt()+1);
            });
            var usage=person.path("analysisStats");
            for(String k:List.of("generated","privateHits","publicHits","merged","failed"))
                totals.put(k,totals.path(k).asLong()+usage.path(k).asLong());
            usage.path("models").fields().forEachRemaining(e->{
                var model=child(models,e.getKey());
                for(String k:List.of("calls","input","output","cached","unknown","estimatedCalls","saved_input","saved_output","saved_cached"))
                    model.put(k,model.path(k).asLong()+e.getValue().path(k).asLong());
            });
        }
        var audit=output.putArray("moderation");
        for(JsonNode pack:state.path("packs"))pack.path("log").forEach(audit::add);
        return output;
    }

    synchronized Map<String,JsonNode> publicPacks() {
        var result=new java.util.LinkedHashMap<String,JsonNode>();
        state.path("packs").fields().forEachRemaining(e -> {
            var p=e.getValue();
            if(visible(p))result.put(e.getKey(),p);
        });
        return result;
    }

    synchronized ObjectNode privateData(String user,String field) {
        JsonNode data=state.path("people").path(user).path(field);
        return data.isObject()?data.deepCopy():json.createObjectNode();
    }

    synchronized void updatePrivate(String user,String field,java.util.function.Consumer<ObjectNode> change) throws IOException {
        updatePrivate(user,field,null,change,ignored->{});
    }

    synchronized void updatePrivate(String user,String field,String reusedPack,java.util.function.Consumer<ObjectNode> change,
                                    java.util.function.Consumer<ObjectNode> stats) throws IOException {
        ObjectNode next=state.deepCopy();
        if(reusedPack!=null) {
            var pack=next.path("packs").path(reusedPack);
            require(visible(pack),"学习包已撤回。");
            if(!user.equals(pack.path("owner").asText()))
                ((ObjectNode)pack).put("reuseCount",pack.path("reuseCount").asLong()+1);
        }
        var me=child(child(next,"people"),user);
        change.accept(child(me,field));
        if(reusedPack!=null || field.equals("analysisCache"))stats.accept(child(me,"analysisStats"));
        store.write(file,next);
        state=next;
    }

    @GetMapping
    synchronized ResponseEntity<?> hub(HttpServletRequest request) {
        String user = CommunityAccounts.username(request);
        JsonNode me = state.path("people").path(user);
        ObjectNode data = json.createObjectNode().put("username",user).put("moderator",isModerator(user));
        if(governance!=null)data.set("featured",json.valueToTree(governance.featured()));
        if(accountRegistry!=null && !user.isEmpty() && governance!=null && governance.activeRun()>0){
            var member=accountRegistry.enrollment(user);
            if(member!=null && member.run()>0 && member.run()==governance.activeRun())data.put("group",member.group());
        }
        ArrayNode packs = data.putArray("packs");
        var counts=engagement();
        var empty=new Counts();
        state.path("packs").fields().forEachRemaining(entry -> {
            JsonNode p = entry.getValue();
            if (canRead(p,user))
                packs.add(packView(entry.getKey(),p,user,me,counts.getOrDefault(entry.getKey(),empty)));
        });
        ObjectNode view=json.createObjectNode();
        me.fields().forEachRemaining(e -> {
            if(!Set.of("chats","analysisCache","learningSignals").contains(e.getKey()))
                view.set(e.getKey(),e.getValue().deepCopy());
        });
        data.set("me",view);
        return ok(data);
    }

    @GetMapping("/history/{id}")
    synchronized ResponseEntity<?> history(@PathVariable String id, HttpServletRequest request) {
        String user = CommunityAccounts.username(request);
        JsonNode p = state.path("packs").path(id);
        if (!p.isObject() || !canRead(p,user))
            return Community.error(404,"学习包未公开。");
        return ok(p.has("versions") ? p.get("versions") : json.createArrayNode());
    }

    // A public profile alone does not opt an existing work into discovery.
    @GetMapping("/works")
    synchronized ResponseEntity<?> gallery() {
        return gallery("");
    }

    @GetMapping("/works/{id}")
    synchronized ResponseEntity<?> gallery(@PathVariable String id) {
        var entries = new java.util.ArrayList<ObjectNode>();
        state.path("people").fields().forEachRemaining(entry -> {
            String author = entry.getKey();
            if (governance != null && governance.disabled(author)) return;
            entry.getValue().path("works").forEach(w -> {
                if (!id.isEmpty() && !id.equals(w.path("id").asText())) return;
                if (!w.path("published").asBoolean() || !w.path("gallery").asBoolean()) return;
                ObjectNode card = json.createObjectNode().put("author",author);
                for (String field : List.of("id","title","text","at","mime","published","course"))
                    if (w.has(field)) card.set(field,w.get(field));
                entries.add(card);
            });
        });
        entries.sort(java.util.Comparator.comparingLong((ObjectNode w) -> w.path("at").asLong()).reversed());
        return ok(entries.stream().limit(60).toList());
    }

    @GetMapping("/profile/{name}")
    synchronized ResponseEntity<?> profile(@PathVariable String name, HttpServletRequest request) {
        JsonNode person = state.path("people").path(name);
        boolean own = name.equals(CommunityAccounts.username(request));
        ObjectNode profile = json.createObjectNode();
        if (own || person.path("profile").path("published").asBoolean()) profile.set("profile",person.get("profile"));
        ArrayNode works=profile.putArray("works");
        person.path("works").forEach(w -> {
            if (own || w.path("published").asBoolean()) works.add(w);
        });
        int followers=0, learners=0;
        var people=state.path("people").fields();
        while(people.hasNext()) {
            var entry=people.next();
            if(entry.getValue().path("following").has(name)) followers++;
            if(name.equals(entry.getKey()))continue;
            var joined=entry.getValue().path("joined").fieldNames();
            while(joined.hasNext()){
                JsonNode p=state.path("packs").path(joined.next());
                if(name.equals(p.path("owner").asText()) && visible(p)) { learners++; break; }
            }
        }
        return ok(profile.put("followers",followers).put("learners",learners));
    }

    @GetMapping("/work/{name}/{id}")
    synchronized ResponseEntity<?> media(@PathVariable String name, @PathVariable String id, HttpServletRequest request) throws IOException {
        JsonNode work=state.path("people").path(name).path("works").path(id);
        if (!work.isObject() || (!work.path("published").asBoolean() && !name.equals(CommunityAccounts.username(request)))
            || !BINARY.contains(work.path("mime").asText())) return Community.error(404,"作品不可见。");
        return ResponseEntity.ok().header("Cache-Control","no-store").header("X-Content-Type-Options","nosniff")
            .header("Content-Type",work.path("mime").asText()).body(Files.readAllBytes(asset(id)));
    }

    private Path asset(String id) {
        return file.resolveSibling("community-works").resolve(id);
    }

    private ObjectNode material(JsonNode input) {
        ObjectNode out=json.createObjectNode().put("title",str(input,"title",90,true))
            .put("summary",str(input,"summary",1500,true)).put("ai",input.path("ai").asBoolean())
            .put("checked",input.path("checked").asBoolean());
        JsonNode list=input.path("chapters");
        require(list.isArray() && list.size()>0 && list.size()<=30,"请保留 1 至 30 个章节。");
        ArrayNode chapters=out.putArray("chapters");
        for(JsonNode part:list) {
            ObjectNode c=chapters.addObject().put("name",str(part,"name",100,true));
            for(String key: List.of("note","card","answer","quiz","solution","faq","exercise","resource"))
                c.put(key,str(part,key,key.equals("note")?2200:1200,false));
            if(part.hasNonNull("second")) c.put("second",number(part,"second",0,359999));
            if(part.hasNonNull("lesson")) c.put("lesson",number(part,"lesson",0,2));
            for(String key: List.of("card","quiz")) {
                String pair=key.equals("card")?"answer":"solution";
                require(c.path(key).asText().isEmpty()==c.path(pair).asText().isEmpty(),"卡片和自测需要同时填写问题与答案。");
            }
            require(List.of("note","card","quiz","faq","exercise","resource").stream()
                .anyMatch(key->!c.path(key).asText().isEmpty()),"每章至少保留一项学习内容。");
        }
        return out;
    }

    private ObjectNode publicSelection(JsonNode selection, int count) {
        ObjectNode clean = json.createObjectNode();
        var skip = clean.putArray("skip");
        var hidden = clean.putArray("hidden");
        require(selection.path("skip").isArray() && selection.path("skip").size() <= count
            && selection.path("hidden").isArray() && selection.path("hidden").size() <= 6, "公开范围无效。");
        for (var i : selection.path("skip")) {
            require(i.isInt() && i.intValue() >= 0 && i.intValue() < count, "公开章节无效。");
            skip.add(i.intValue());
        }
        for (var field : selection.path("hidden")) {
            require(Set.of("note","card","quiz","exercise","faq","resource").contains(field.asText()), "公开栏目无效。");
            hidden.add(field.asText());
        }
        return clean;
    }

    private ObjectNode selectedMaterial(ObjectNode draft, JsonNode selection) {
        ObjectNode shared = draft.deepCopy();
        var chapters = shared.putArray("chapters");
        var skipped = new java.util.HashSet<Integer>();
        selection.path("skip").forEach(v -> skipped.add(v.intValue()));
        int index = 0;
        for (var part : draft.path("chapters")) {
            if (skipped.contains(index++)) continue;
            ObjectNode chapter = part.deepCopy();
            for (var field : selection.path("hidden")) {
                chapter.remove(field.asText());
                if ("card".equals(field.asText())) chapter.remove("answer");
                if ("quiz".equals(field.asText())) chapter.remove("solution");
            }
            chapters.add(chapter);
        }
        return material(shared);
    }

    private static final List<String> DIMENSIONS = List.of("clarity","accuracy","practice");

    // Only the author's pending suggestions can be credited, never arbitrary names
    // or unredacted messages supplied by the editor.
    private void acknowledge(ObjectNode pack, JsonNode selected, ObjectNode live) {
        if (selected.isMissingNode()) return;
        require(selected.isArray() && selected.size() <= 50,"一次最多采纳 50 条建议。");
        if (selected.isEmpty()) return;
        ArrayNode credits = live.putArray("contributions");
        for (JsonNode pick : selected) {
            String name = str(pick,"name",24,true);
            JsonNode feedback = pack.path("suggestions").path(name);
            require(feedback.isObject() && !feedback.has("accepted")
                && pick.path("at").asLong(-1)==feedback.path("at").asLong(),
                "建议已发生变化，请刷新核对后再发布。");
            ((ObjectNode)feedback).put("accepted",pack.path("versions").size()+1);
            var credit = credits.addObject();
            credit.put("kind",feedback.path("kind").asText("纠错"));
            if (feedback.path("signed").asBoolean()) credit.put("name",name);
        }
    }

    private String savePack(ObjectNode all, String user, JsonNode body) {
        String id=str(body,"id",36,false);
        ObjectNode p;
        if(id.isEmpty()) {
            require(all.size()<500,"学习包数量已达上限。");
            String course=str(body,"course",60,true);
            require(validCourse(course),"请关联一门当前可用的课程。");
            id=UUID.randomUUID().toString();
            p=all.putObject(id).put("owner",user).put("course",course);
            p.putArray("versions");
            if (body.hasNonNull("copyOf")) {
                String original = str(body,"copyOf",36,true);
                JsonNode source = all.path(original);
                require(visible(source) && course.equals(source.path("course").asText()), "原学习包不可用，请重新选择。");
                int version = number(body,"sourceVersion",1,source.path("versions").size());
                p.putObject("credit").put("id",original).put("owner",source.path("owner").asText()).put("version",version);
            }
        } else {
            require(user.equals(all.path(id).path("owner").asText()),"仅作者可编辑学习包。");
            p=(ObjectNode) all.get(id);
            require(body.path("revision").asInt(-1)==p.path("revision").asInt(),"学习包已在其他设备更新，请刷新。");
        }
        ObjectNode draft=material(body.path("draft"));
        AnalysisSharing.bind(state.path("people").path(user).path("analysisCache"),p,body.path("draft"),draft);
        if (body.has("selection")) p.set("selection",publicSelection(body.path("selection"),draft.path("chapters").size()));
        p.set("draft",draft);
        p.put("revision",p.path("revision").asInt()+1);
        if(body.path("publish").asBoolean()) {
            require(!p.path("blocked").asBoolean() && validCourse(p.path("course").asText()),"学习包或关联课程当前不可发布。");
            require(body.path("confirmed").asBoolean(),"请核对公开内容和分享权限。");
            ObjectNode live=p.has("selection") ? selectedMaterial(draft,p.path("selection")) : material(body.path("content"));
            AnalysisSharing.publish(p,draft,live,body.path("allowReuse").asBoolean());
            acknowledge(p,body.path("accept"),live);
            p.remove("ratings");
            if(draft.path("ai").asBoolean()) live.put("ai",true);
            long now=System.currentTimeMillis();
            ((ArrayNode)p.get("versions")).add(live.put("at",now));
            p.put("published",true).put("updated",now);
        }
        return id;
    }
    private void event(ObjectNode me, JsonNode body, ObjectNode all) {
        String day=str(body,"day",10,true);
        try { LocalDate.parse(day); } catch (java.time.DateTimeException e) { throw new IllegalArgumentException("学习日期无效。"); }
        ObjectNode days=child(me,"days");
        ObjectNode row=child(days,day);
        String type=str(body,"type",20,true);
        String key=str(body,"key",100,false);
        if (type.equals("time")) {
            int seconds=number(body,"seconds",1,60);
            long now=System.currentTimeMillis();
            long elapsed=Math.max(0,(now-me.path("lastTime").asLong())/1000);
            if (elapsed+1>=seconds) {
                row.put("seconds",Math.min(86400,row.path("seconds").asInt()+seconds));
                me.put("lastTime",now);
            }
            return;
        }
        require(key.matches("[a-zA-Z0-9/-]{1,100}"),"学习记录无效。");
        if (key.startsWith("pack/")) {
            String[] fields=key.split("/");
            require(fields.length==4,"学习包记录无效。");
            JsonNode p=all.path(fields[1]);
            require(visible(p) && p.path("versions").size()==Integer.parseInt(fields[2])
                && me.path("joined").has(fields[1]),"请先加入学习或刷新学习包版本。");
            int index=Integer.parseInt(fields[3]);
            require(index>=0 && index<p.path("versions").path(p.path("versions").size()-1).path("chapters").size(),"章节无效。");
        }
        switch(type) {
            case "lesson" -> {
                child(row,"lessons").put(key,true);
                child(me,"completed").put(key,true);
            }
            case "quiz" -> {
                boolean right=body.path("right").asBoolean();
                row.put("quizzes",row.path("quizzes").asInt()+1);
                if(right) child(me,"wrong").remove(key);
                else {
                    child(me,"wrong").put(key,day);
                    row.put("misses",row.path("misses").asInt()+1);
                }
            }
            case "review" -> {
                row.put("reviews",row.path("reviews").asInt()+1);
                if(key.startsWith("qa/")) require(me.path("qaCards").has(key.substring(3)),"卡片不存在。");
                if(key.startsWith("pack/") || key.startsWith("qa/")) {
                    ObjectNode card=child(child(me,"deck"),key);
                    int stage=body.path("right").asBoolean()? Math.min(5,card.path("stage").asInt()+1):0;
                    long wait=new long[]{600,86400,259200,604800,1209600,2592000}[stage];
                    card.put("stage",stage).put("due",System.currentTimeMillis()+wait*1000);
                }
            }
            default -> throw new IllegalArgumentException("学习活动无效。");
        }
    }

    private static boolean matchesHeader(String mime, byte[] data) {
        // Check container signatures before accepting an attachment under a browser media type.
        String header = new String(data,0,Math.min(data.length,12),java.nio.charset.StandardCharsets.ISO_8859_1);
        return switch (mime) {
            case "image/jpeg" -> header.startsWith("\u00ff\u00d8\u00ff");
            case "image/png" -> header.startsWith("\u0089PNG\r\n\u001a\n");
            case "image/webp" -> header.startsWith("RIFF") && header.startsWith("WEBP",8);
            case "audio/wav" -> header.startsWith("RIFF") && header.startsWith("WAVE",8);
            case "audio/ogg" -> header.startsWith("OggS");
            case "audio/webm" -> header.startsWith("\u001a\u0045\u00df\u00a3");
            case "audio/mp4" -> header.startsWith("ftyp",4);
            case "audio/mpeg" -> header.startsWith("ID3") ||
                (data.length>=2 && (data[0]&255)==255 && (data[1]&224)==224);
            default -> false;
        };
    }

    private String work(ObjectNode me, JsonNode body) throws IOException {
        ObjectNode works=child(me,"works");
        String id=str(body,"id",36,false);
        if(!id.isEmpty()) {
            require(works.has(id),"未找到作品。");
            if(body.path("remove").asBoolean()) works.remove(id);
            else {
                ObjectNode w = (ObjectNode)works.get(id);
                if (body.has("course")) {
                    String course = str(body,"course",64,false);
                    if (course.isEmpty()) w.remove("course");
                    else {
                        require(validCourse(course),"请关联一门当前可见的课程。");
                        w.put("course",course);
                    }
                    return id;
                }
                boolean published = body.path("published").asBoolean();
                boolean gallery = published && w.path("published").asBoolean() && body.path("gallery").asBoolean();
                w.put("published",published).put("gallery",gallery);
            }
            return id;
        }
        require(works.size()<60,"最多保留 60 件作品。");
        id=UUID.randomUUID().toString();
        ObjectNode w=works.putObject(id).put("id",id).put("title",str(body,"title",90,true))
            .put("text",str(body,"text",1200,true)).put("at",System.currentTimeMillis())
            .put("published",body.path("published").asBoolean());
        if (body.hasNonNull("course")) {
            String course = str(body,"course",64,true);
            require(validCourse(course),"请关联一门当前可见的课程。");
            w.put("course",course);
        }
        if(body.hasNonNull("media")) {
            String mime=str(body,"mime",40,true);
            require(BINARY.contains(mime),"请使用图片或音频。");
            byte[] bytes=Base64.getDecoder().decode(str(body,"media",4200000,true));
            require(bytes.length>0 && bytes.length<=3_000_000,"每个附件最多 3 MB。");
            require(matchesHeader(mime,bytes),"附件与所选格式不符，请检查后重新选择。");
            Files.createDirectories(asset(id).getParent());
            Files.write(asset(id),bytes);
            w.put("mime",mime);
        }
        return id;
    }

    private void preferences(ObjectNode me, JsonNode body) {
        ObjectNode prefs=json.createObjectNode().put("goal",str(body,"goal",200,true))
            .put("minutes",number(body,"minutes",5,240)).put("weeks",number(body,"weeks",1,12))
            .put("category",str(body,"category",20,true)).put("level",str(body,"level",20,true))
            .put("format",str(body,"format",20,true)).put("start",str(body,"start",10,true));
        require(Recommendations.isCategory(prefs.path("category").asText()),"请选择有效分类。");
        require(Set.of("零基础","有基础").contains(prefs.path("level").asText())
            && Set.of("不限","图文","视频").contains(prefs.path("format").asText()),"请选择有效学习偏好。");
        try { LocalDate.parse(prefs.path("start").asText()); }
        catch(java.time.DateTimeException e){throw new IllegalArgumentException("计划日期无效。");}
        me.set("prefs",prefs);
    }

    @PostMapping(value="/{action}",headers="X-ClipMind=local")
    synchronized ResponseEntity<?> change(@PathVariable String action,@RequestBody JsonNode body,
                                          HttpServletRequest request) throws IOException {
        String user=CommunityAccounts.username(request);
        if(user.isEmpty()) return Community.error(401,"请先登录账号。");
        if(!user.equals(body.path("username").asText())) return Community.error(409,"账号已变化，请刷新后重试。");
        ObjectNode next=state.deepCopy();
        ObjectNode all=child(next,"packs");
        ObjectNode me=child(child(next,"people"),user);
        String id=str(body,"id",36,false);
        boolean active=body.path("active").asBoolean();
        switch(action) {
            case "save" -> id=savePack(all,user,body);
            case "signal" -> LearningMetrics.signal(child(me,"learningSignals"),body,System.currentTimeMillis());
            case "event" -> {
                event(me,body,all);
                if(!"time".equals(body.path("type").asText()))
                    LearningMetrics.record(child(me,"learningSignals"),System.currentTimeMillis());
            }
            case "prefs" -> preferences(me,body);
            case "seen" -> me.put("seen",System.currentTimeMillis());
            case "follow" -> {
                require(id.matches("[a-z0-9_]{3,24}") && !user.equals(id),"请选择其他贡献者。");
                if(active) child(me,"following").put(id,System.currentTimeMillis());
                else child(me,"following").remove(id);
            }
            case "work" -> id=work(me,body);
            case "profile" -> {
                ObjectNode profile=me.putObject("profile").put("published",body.path("published").asBoolean())
                    .put("bio",str(body,"bio",350,false)).put("skills",str(body,"skills",600,false));
                for(String key: List.of("courses","routes","timeline"))
                    profile.put(key,str(body,key,1200,false));
            }
            default -> {
                require(all.has(id),"学习包不存在。");
                ObjectNode p=(ObjectNode)all.get(id);
                boolean own=user.equals(p.path("owner").asText());
                boolean available=visible(p);
                switch(action) {
                    case "withdraw" -> {
                        require(own,"仅作者可撤回。");
                        p.put("published",false).put("revision",p.path("revision").asInt()+1);
                    }
                    case "saved", "joined" -> {
                        require(!active || available,"学习包已撤回。");
                        ObjectNode list=child(me,action);
                        if(active && !list.has(id)) list.put(id,System.currentTimeMillis());
                        if(!active) list.remove(id);
                    }
                    case "rate" -> {
                        require(available && !own,"仅可评价他人公开的学习包。");
                        require(body.path("version").asInt(-1)==p.path("versions").size(),"版本已变更，请查看最新内容后再评分。");
                        ObjectNode ratings = child(p,"ratings");
                        if(body.path("remove").asBoolean()) ratings.remove(user);
                        else {
                            ObjectNode rating = ratings.putObject(user);
                            for(String field : DIMENSIONS) rating.put(field,number(body,field,1,5));
                        }
                    }
                    case "vote" -> {
                        require(!own && available,"仅可评价他人公开的学习包。");
                        child(me,"votes").put(id,number(body,"value",-1,1));
                    }
                    case "suggest", "report" -> {
                        require(!own && available,"请对其他公开学习包操作。");
                        String field=action.equals("suggest")?"suggestions":"reports";
                        int latest = p.path("versions").size();
                        long previous = p.path(field).path(user).path("at").asLong();
                        ObjectNode feedback = child(p,field).putObject(user).put("text",str(body,"text",500,true))
                            .put("version",latest).put("at",Math.max(previous+1,System.currentTimeMillis()));
                        if (action.equals("suggest")) {
                            require(!body.has("version") || body.path("version").asInt()==latest,"版本已更新，请刷新后再反馈。");
                            String kind = body.path("kind").asText("纠错");
                            require(Set.of("纠错","补充").contains(kind),"请选择反馈类型。");
                            feedback.put("kind",kind).put("signed",body.path("signed").isBoolean() && body.path("signed").asBoolean());
                        }
                    }
                    case "moderate" -> {
                        if(!isModerator(user)) return Community.error(403,"仅指定审核员可处理举报。");
                        require(body.path("active").isBoolean() && (available || p.path("blocked").asBoolean()
                            || p.path("reports").size()>0),"只能审核公开或已举报的学习包。");
                        Governance.append(p,user,"moderate",id,body.path("active"));
                        p.put("blocked",active);
                        p.remove("reports");
                    }
                    default -> throw new IllegalArgumentException("未知操作。");
                }
            }
        }
        store.write(file,next);
        state=next;
        if(action.equals("work") && body.path("remove").asBoolean()) Files.deleteIfExists(asset(id));
        return ok(json.createObjectNode().put("id",id));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ResponseEntity<?> invalid(IllegalArgumentException error) {
        String message=error.getMessage();
        return Community.error(400,message!=null && message.matches(".*[一-龥].*") ? message : "提交内容格式有误。");
    }

    @ExceptionHandler(IOException.class)
    ResponseEntity<?> failed() {
        return Community.error(503,"读写失败，请检查数据目录。");
    }
}
