package com.clipmind.storage;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.*;
import java.io.IOException;
import java.sql.*;
import java.util.*;

/** Reversible split between legacy API aggregates and relational entities. */
final class CommunityRows {
    enum Section {
        ACCOUNTS("accounts","account"), SOURCES("recommendations","recommendation"),
        NOTES("notes","note"), ROUTES("learning-routes","route","route_step"),
        SAVED("route-favorites","route_favorite"), PROGRESS("learning-progress","progress"),
        GOVERNANCE("governance","governance"), HUB("learning-hub","pack","pack_version","learner","activity");
        final String file;
        final List<String> tables;
        Section(String key, String... tables) {
            this.file="community-"+key+".json";
            this.tables=List.of(tables);
        }
        JsonNode empty() {
            return switch(this) {
                case GOVERNANCE, PROGRESS, SAVED, HUB -> JsonNodeFactory.instance.objectNode();
                default -> JsonNodeFactory.instance.arrayNode();
            };
        }
        static Section of(String name) {
            return Arrays.stream(values()).filter(s -> s.file.equals(name)).findFirst().orElseThrow();
        }
    }

    record Key(String table, String id, String item) {}
    record Row(int position, JsonNode value) {}
    private static final Set<String> ACTIVITIES = Set.of("days","deck","wrong","completed","saved",
        "joined","votes","following","works","chats","qaCards","analysisCache");
    final Map<Key,Row> rows = new LinkedHashMap<>();
    final Section section;

    private CommunityRows(Section section) { this.section=section; }

    void put(String table, String id, String item, int position, JsonNode value) {
        if(id.isBlank() || rows.putIfAbsent(new Key(table,id,item),new Row(position,value))!=null)
            throw new IllegalArgumentException("Missing or duplicate identity in "+table);
    }

    private static void check(boolean valid) {
        if(!valid) throw new IllegalArgumentException("Unexpected legacy data format");
    }

    private void parts(String table, String parent, JsonNode parts) {
        check(parts.isArray());
        for(int i=0;i<parts.size();i++) put(table,parent,Integer.toString(i+1),i,parts.get(i));
    }

    private void properties(String table, String owner, String group, JsonNode map) {
        check(map.isObject());
        map.fields().forEachRemaining(e -> put(table,owner,group+"/"+e.getKey(),0,e.getValue()));
    }

    static CommunityRows split(Section section, JsonNode input) {
        var result=new CommunityRows(section);
        check(input!=null && section.empty().getNodeType()==input.getNodeType());
        switch(section) {
            case GOVERNANCE -> input.fields().forEachRemaining(e -> result.put("governance",e.getKey(),null,0,e.getValue()));
            case HUB -> {
                input.fieldNames().forEachRemaining(k -> check(k.equals("packs") || k.equals("people")));
                for(String group : List.of("packs","people")) {
                    if(!input.has(group)) continue;
                    check(input.get(group).isObject());
                    int pos=0;
                    var entries=input.get(group).fields();
                    while(entries.hasNext()) {
                        var e=entries.next();
                        var id=e.getKey();
                        check(e.getValue().isObject());
                        ObjectNode v=e.getValue().deepCopy();
                        if(group.equals("packs")) {
                            JsonNode versions=v.remove("versions");
                            result.put("pack",id,null,pos++,v);
                            if(versions!=null) result.parts("pack_version",id,versions);
                        } else {
                            for(String k:ACTIVITIES) if(v.has(k) && !v.get(k).isEmpty())
                                result.properties("activity",id,k,v.remove(k));
                            result.put("learner",id,null,pos++,v);
                        }
                    }
                }
            }
            case SAVED -> input.fields().forEachRemaining(e -> {
                check(e.getValue().isArray());
                int i=0;
                for(var id:e.getValue()) result.put("route_favorite",e.getKey(),id.asText(),i++,id);
            });
            case PROGRESS -> input.fields().forEachRemaining(e -> {
                check(e.getValue().isObject());
                e.getValue().fields().forEachRemaining(g -> result.properties("progress",e.getKey(),g.getKey(),g.getValue()));
            });
            default -> {
                int i=0;
                for(var item:input) {
                    check(item.isObject());
                    ObjectNode obj=item.deepCopy();
                    String id=obj.path(section==Section.ACCOUNTS?"username":"id").asText("");
                    result.put(section.tables.getFirst(),id,null,i++,obj);
                    if(section==Section.ROUTES) result.parts("route_step",id,obj.remove("steps"));
                }
            }
        }
        return result;
    }

    private static ObjectNode object(JsonNode root,String field) {
        ObjectNode node=(ObjectNode)root;
        return node.has(field)? (ObjectNode)node.get(field) : node.putObject(field);
    }

    JsonNode assemble() {
        JsonNode root=section.empty();
        Map<String,ObjectNode> parents=new HashMap<>();
        for(var table:section.tables) {
            rows.forEach((key,row) -> {
                if(!key.table.equals(table))return;
                String id=key.id;
                JsonNode value=row.value.deepCopy();
                switch(table) {
                    case "route" -> {
                        ObjectNode route=(ObjectNode)value;
                        route.putArray("steps");
                        parents.put(id,route);
                        ((ArrayNode)root).add(route);
                    }
                    case "route_step" -> ((ArrayNode)parents.get(id).get("steps")).add(value);
                    case "route_favorite" -> {
                        ObjectNode favorites=(ObjectNode)root;
                        if(!favorites.has(id))favorites.putArray(id);
                        ((ArrayNode)favorites.get(id)).add(value);
                    }
                    case "progress","activity" -> {
                        ObjectNode actor;
                        if(table.equals("progress")) {
                            actor=object(root,id);
                            for(String g:List.of("courses","recommendations","bookmarks","reviews"))object(actor,g);
                        } else actor=object(object(root,"people"),id);
                        int slash=key.item.indexOf('/');
                        object(actor,key.item.substring(0,slash)).set(key.item.substring(slash+1),value);
                    }
                    case "pack" -> {
                        ((ObjectNode)value).putArray("versions");
                        object(root,"packs").set(id,value);
                    }
                    case "pack_version" -> ((ArrayNode)root.path("packs").path(id).get("versions")).add(value);
                    case "governance" -> ((ObjectNode)root).set(id,value);
                    case "learner" -> object(root,"people").set(id,value);
                    default -> ((ArrayNode)root).add(value);
                }
            });
        }
        return root;
    }

    static boolean child(String table) {
        return Set.of("route_step","route_favorite","progress","pack_version","activity").contains(table);
    }

    static CommunityRows load(Connection c,Section section,ObjectMapper mapper) throws SQLException,IOException {
        var result=new CommunityRows(section);
        for(String table:section.tables) {
            String fields=child(table)?"parent,item":"id,NULL";
            try(var s=c.createStatement();var rs=s.executeQuery("SELECT "+fields+",ordinal,payload FROM community."+table+" ORDER BY ordinal,1")) {
                while(rs.next()) result.put(table,rs.getString(1),rs.getString(2),rs.getInt(3),mapper.readTree(rs.getString(4)));
            }
        }
        return result;
    }

    void save(Connection c,CommunityRows before,ObjectMapper mapper) throws SQLException,IOException {
        for(String table:section.tables.reversed()) {
            boolean sub=child(table);
            try(var del=c.prepareStatement("DELETE FROM community."+table+" WHERE "+(sub?"parent=? AND item=?":"id=?"))) {
                for(Key k:before.rows.keySet()) if(k.table.equals(table)&&!rows.containsKey(k)) {
                    del.setString(1,k.id);
                    if(sub)del.setString(2,k.item);
                    del.addBatch();
                }
                del.executeBatch();
            }
        }
        for(String table:section.tables) {
            boolean sub=child(table);
            String fields=sub?"parent,item":"id";
            String sql="INSERT INTO community."+table+"("+fields+",ordinal,payload) VALUES ("+
                (sub?"?,?,":"?,")+"?,?::jsonb) ON CONFLICT ("+fields+") DO UPDATE SET ordinal=excluded.ordinal,payload=excluded.payload";
            try(var up=c.prepareStatement(sql)) {
                for(var entry:rows.entrySet()) {
                    var k=entry.getKey();
                    var row=entry.getValue();
                    if(!k.table.equals(table)||row.equals(before.rows.get(k)))continue;
                    int n=1;
                    up.setString(n++,k.id);
                    if(sub)up.setString(n++,k.item);
                    up.setInt(n++,row.position);
                    up.setString(n,mapper.writeValueAsString(row.value));
                    up.addBatch();
                }
                up.executeBatch();
            }
        }
    }
}
