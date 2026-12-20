package com.clipmind;

import com.clipmind.storage.CommunityStore;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Path;
import java.util.*;

@Component
final class Governance {
    private final CommunityStore store;
    private final String owner;
    private final Path file;
    private volatile ObjectNode state;

    Governance(ObjectMapper json, CommunityStore store, @Value("${clipmind.data}") String data,
               @Value("${clipmind.moderator:}") String owner) throws IOException {
        this.store=store;
        this.owner=owner;
        file=Path.of(data).toAbsolutePath().resolveSibling("community-governance.json");
        state=json.readValue(store.read(file),ObjectNode.class);
    }

    boolean flag(String type,String id){return state.path(type).path(id).asBoolean();}
    boolean owner(String user){return !user.isBlank() && owner.equals(user);}
    boolean disabled(String user){return !owner(user) && flag("disable",user);}
    boolean moderator(String user){
        return owner(user) || (!owner.isBlank() && !disabled(user) && flag("role",user));
    }
    List<String> featured(){
        var ids=new ArrayList<String>();
        state.path("feature").fieldNames().forEachRemaining(ids::add);
        return ids;
    }
    long activeRun() {
        var snapshot=state;
        return snapshot.path("experiment").path("discovery").asBoolean()?snapshot.path("run").asLong():0;
    }
    JsonNode settings(){return state.deepCopy();}

    static void append(ObjectNode node,String actor,String type,String target,JsonNode value){
        ArrayNode log=node.has("log")?(ArrayNode)node.get("log"):node.putArray("log");
        if(log.size()>=250)log.remove(0);
        log.addObject().put("at",System.currentTimeMillis()).put("by",actor)
            .put("type",type).put("target",target).set("value",value);
    }

    synchronized void change(String actor,String type,String id,JsonNode value) throws IOException {
        if(!moderator(actor))throw new IllegalStateException("Role changed");
        var next=state.deepCopy();
        if(type.equals("experiment")){
            if(flag(type,id)==value.asBoolean())return;
            if(value.asBoolean())next.put("run",System.currentTimeMillis()).remove("stopped");
            else next.put("stopped",System.currentTimeMillis());
        }
        ObjectNode group=next.has(type)?(ObjectNode)next.get(type):next.putObject(type);
        if(value.isBoolean() && !value.booleanValue())group.remove(id);
        else group.set(id,value);
        append(next,actor,type,id,value);
        store.write(file,next);
        state=next;
    }
}
