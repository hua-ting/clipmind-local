package com.clipmind;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.*;
import org.slf4j.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;

@Service
final class Library {
    private static final Logger log=LoggerFactory.getLogger(Library.class);
    private final ObjectMapper json;
    private final LocalWorker worker;
    final Path root;
    private final ExecutorService queue=Executors.newSingleThreadExecutor();
    private final Map<String, ObjectNode> catalog=new ConcurrentHashMap<>();

    private final StreamQueue streams;
    Library(@Value("${clipmind.data}") String data, ObjectMapper json, LocalWorker worker) {
        this.root=Path.of(data).toAbsolutePath().normalize();
        this.json=json;
        this.worker=worker;
        streams=worker!=null && "streams".equals(System.getenv("CLIPMIND_QUEUE"))?
                new StreamQueue(this::process,this::transition,catalog::containsKey):null;
    }
    @PostConstruct
    void load() throws Exception {
        Files.createDirectories(root);
        // A crashed attempt may leave every file in place before its SQL commit.
        Map<String,String> unfinished=streams==null?Map.of():streams.unfinished();
        try(var dirs=Files.list(root)) {
            for(Path dir:dirs.filter(p->p.getFileName().toString().matches("[0-9a-f]{64}")).toList()) {
                if(!Files.isRegularFile(dir.resolve("input.json"))) continue;
                try {
                    ObjectNode meta=(ObjectNode)json.readTree(dir.resolve("input.json").toFile());
                    String id=dir.getFileName().toString();
                    if (!id.equals(meta.path("id").asText()) ||
                        !meta.path("file").asText().matches("original[.](mp4|mp3|m4a)")) continue;
                    catalog.put(id,meta);
                    if ("DEAD".equals(unfinished.get(id))) update(id,"FAILED",0);
                    else if (unfinished.containsKey(id)) enqueue(id);
                    else if (!Files.exists(dir.resolve("screen.json")) && !Files.exists(dir.resolve("failed"))) enqueue(id);
                    else if (List.of("summary.json","transcript.json","index.npz","frames.json").stream()
                            .allMatch(name->Files.isRegularFile(dir.resolve(name)))) ready(id);
                    else if(Files.exists(dir.resolve("failed"))) update(id,"FAILED",0);
                    else enqueue(id);
                } catch (Exception e) { log.warn("Cannot read {}",dir,e); }
            }
        }
        installDemo("code","Java 实战 · 缓存查询的四次演变",101);
        installDemo("cache","缓存设计 · 从击穿到一致性",100);
        installDemo("queue","消息队列 · 可靠投递与重试",99);
        if(streams!=null)streams.start();
    }

    private void installDemo(String name,String title,long order) throws Exception {
        Path file=Path.of("demo",name+".mp4");
        if (Files.isRegularFile(file)) try(var in=Files.newInputStream(file)) {
            var stored=store(in,"mp4",title,"ClipMind · 中文合成示例",order);
            catalog.computeIfPresent(stored.path("id").asText(),(id,m)->m.deepCopy()
                .put("title",title).put("source","ClipMind · 中文合成示例"));
        }
    }

    ObjectNode upload(MultipartFile file) throws Exception {
        String name=Objects.requireNonNullElse(file.getOriginalFilename(),"").replace('\\','/');
        name=name.substring(name.lastIndexOf('/')+1);
        int dot=name.lastIndexOf('.');
        String ext=name.substring(dot+1).toLowerCase(Locale.ROOT);
        if(file.isEmpty() || dot<1 || !Set.of("mp3","m4a","mp4").contains(ext))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"请选择 MP4、MP3 或 M4A 文件");
        try(var in=file.getInputStream()) {
            return store(in,ext,name.substring(0,dot),"本地导入",System.currentTimeMillis());
        }
    }

    private ObjectNode store(InputStream stream,String ext,String title,String source,long created) throws Exception {
        return store(out->stream.transferTo(out),ext,title,source,created);
    }

    interface MediaWriter {void write(OutputStream out) throws IOException;}

    ObjectNode store(MediaWriter writer,String ext,String title,String source,long created) throws Exception {
        Path temp=Files.createTempFile(root,"incoming-", ".part");
        try {
            MessageDigest md=MessageDigest.getInstance("SHA-256");
            try(var out=new DigestOutputStream(Files.newOutputStream(temp),md)){
                writer.write(out);
            }
            String id=HexFormat.of().formatHex(md.digest());
            synchronized(this) {
                if(catalog.containsKey(id)) return get(id);
                var dir=Files.createDirectories(root.resolve(id));
                String file="original."+ext;
                Files.move(temp,dir.resolve(file),StandardCopyOption.REPLACE_EXISTING);
                ObjectNode meta=json.createObjectNode().put("id",id).put("file",file)
                        .put("title",title).put("source",source).put("created",created);
                json.writeValue(dir.resolve("input.tmp").toFile(),meta);
                Files.move(dir.resolve("input.tmp"),dir.resolve("input.json"),StandardCopyOption.ATOMIC_MOVE);
                catalog.put(id,meta);
                enqueue(id);
                return get(id);
            }
        } finally { Files.deleteIfExists(temp); }
    }

    ObjectNode get(String id) {
        var item=catalog.get(id);
        if(item==null)throw new ResponseStatusException(HttpStatus.NOT_FOUND,"未找到媒体");
        return item;
    }
    List<ObjectNode> all() {
        return catalog.values().stream().sorted(Comparator.comparingLong((ObjectNode m)->m.path("created").asLong())
                .reversed()).toList();
    }
    private void update(String id,String status,int percent) {
        catalog.computeIfPresent(id,(key,old)->old.deepCopy().put("status",status).put("progress",percent));
    }
    private void ready(String id) throws IOException {
        var meta=get(id).deepCopy();
        var stats=(ObjectNode)json.readTree(root.resolve(id).resolve("summary.json").toFile());
        meta.setAll(stats);
        Path screen=root.resolve(id).resolve("screen.json");
        if(Files.exists(screen)){
            JsonNode info=json.readTree(screen.toFile());
            meta.put("screens",info.path("rows").size());
            meta.put("ocrSeconds",info.path("seconds").asDouble());
            var versions=new ArrayList<Integer>();
            String last="";
            for(var row:info.path("rows")){
                boolean hasFile=false;
                var code=new StringBuilder();
                int count=0;
                for(var line:row.path("lines")){
                    String value=java.text.Normalizer.normalize(line.path("text").asText(),java.text.Normalizer.Form.NFKC).strip();
                    if(!hasFile) hasFile=value.matches("(?i).+[.](java|py|js|ts|go|cpp|rs|kt)");
                    else if(value.matches(".*[=;(){}].*")){
                        code.append(value.replaceAll("\\s",""));
                        count++;
                    }
                }
                if(count>=2 && !last.contentEquals(code)){
                    versions.add(row.path("at").asInt());
                    last=code.toString();
                }
            }
            if(versions.size()>1)meta.put("codeAt",versions.get(Math.min(2,versions.size()-1)));
        }
        catalog.put(id,meta.put("status","READY").put("progress",100));
    }

    synchronized ObjectNode retry(String id) throws IOException {
        if ("FAILED".equals(get(id).path("status").asText())) {
            Files.deleteIfExists(root.resolve(id).resolve("failed"));
            if(streams==null)enqueue(id);
            else {
                update(id,"QUEUED",0);
                try {streams.submit(id,true);}
                catch(RuntimeException e){
                    update(id,"FAILED",0);
                    throw new IOException("任务没有持久化，请重试",e);
                }
            }
        }
        return get(id);
    }
    private void enqueue(String id) {
        update(id,"QUEUED",0);
        if(streams!=null){
            try {streams.submit(id,false);}
            catch(RuntimeException e){update(id,"FAILED",0);log.warn("Cannot submit task",e);}
            return;
        }
        queue.submit(()->{
            Path dir=root.resolve(id);
            try {
                process(id,ignored->{});
                ready(id);
            } catch(Exception e) {
                log.warn("Processing failed for {}",id,e);
                if(!queue.isShutdown()) {
                    try { Files.writeString(dir.resolve("failed"),"retry"); } catch (IOException ignored) { }
                    update(id,"FAILED",0);
                }
            }
        });
    }
    private void process(String id,java.util.function.Consumer<Runnable> registerCancel) throws Exception {
        worker.ingest(root.resolve(id),registerCancel,line->{
                    var fields=line.split(" ");
                    switch(fields[0]) {
                        case "AUDIO" -> update(id,"AUDIO",3);
                        case "ASR" -> update(id,"ASR",8+Math.min(100,Integer.parseInt(fields[1]))*64/100);
                        case "FRAMES" -> update(id,"FRAMES",75);
                        case "INDEX" -> update(id,"INDEX",80);
                        case "OCR" -> {
                            if(streams!=null)return; // Wait for the lease-guarded commit before exposing sources.
                            if(!"OCR".equals(get(id).path("status").asText())) {
                                try{ ready(id); }catch(IOException e){throw new UncheckedIOException(e);}
                            }
                            update(id,"OCR",83+Integer.parseInt(fields[1])*16/100);
                        }
                    }
                });
        if(streams!=null){
            var dir=root.resolve(id);
            for(String name:List.of("summary.json","transcript.json","screen.json","frames.json","index.npz")){
                if(!Files.isRegularFile(dir.resolve(name)) || Files.size(dir.resolve(name))==0)
                    throw new IOException("Incomplete worker output: "+name);
            }
            if(!json.readTree(dir.resolve("summary.json").toFile()).isObject() ||
               !json.readTree(dir.resolve("screen.json").toFile()).isObject())
                throw new IOException("Invalid worker metadata");
        }
    }

    private void transition(String id,String status){
        if("READY".equals(status)){
            try { ready(id); }catch(IOException e){update(id,"FAILED",0);}
        }else update(id,status,0);
    }

    Map<String,Object> tasks(){
        return streams==null?Map.of("driver","local","online",true,"jobs",List.of()):streams.stats();
    }
    JsonNode search(String query,int limit,String source) throws IOException {
        List<String> ids=all().stream().filter(m->Set.of("READY","OCR").contains(m.path("status").asText()))
                .map(m->m.path("id").asText()).toList();
        return worker.search(root,ids,query,limit,source);
    }
    @PreDestroy
    void shutdown() {if(streams!=null)streams.close();queue.shutdownNow();}
}
