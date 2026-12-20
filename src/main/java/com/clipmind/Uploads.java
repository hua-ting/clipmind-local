package com.clipmind;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import static org.springframework.http.HttpStatus.*;

/** Resumable transfers for the local workspace. A random upload ID is the resume handle. */
@RestController
@RequestMapping("/api/uploads")
final class Uploads {
    static final int PART=4*1024*1024;
    static final long MAX=2L*1024*1024*1024;
    static final long TTL=86_400_000L;
    record Start(String name,long size){}
    record Ticket(UUID id,String name,long size,int partSize,Map<Integer,String> hashes,String mediaId) {
        int parts(){return (int)((size+partSize-1)/partSize);}
        int length(int index){return (int)Math.min(partSize,size-(long)index*partSize);}
    }
    private static final class Session {
        volatile Ticket ticket;
        volatile long touched;
        Session(Ticket ticket,long touched){this.ticket=ticket;this.touched=touched;}
    }
    private final Map<UUID,Session> sessions=new ConcurrentHashMap<>();
    private final Semaphore buffers=new Semaphore(4);
    private final Path root;
    private final Library library;
    private final ObjectMapper json;

    Uploads(Library library,ObjectMapper json){
        this.library=library;
        this.json=json;
        root=library.root.resolve(".transfers");
    }

    @PostConstruct
    void load() throws IOException {
        Files.createDirectories(root);
        try(var dirs=Files.list(root)){
            for(Path dir:dirs.filter(p->Files.isDirectory(p,LinkOption.NOFOLLOW_LINKS)).toList()){
                UUID id;
                try{id=UUID.fromString(dir.getFileName().toString());}catch(IllegalArgumentException e){continue;}
                Path path=dir.resolve("ticket.json");
                if(!Files.exists(path)){removeFiles(dir);continue;}
                Ticket ticket;
                try{
                    ticket=json.readValue(path.toFile(),Ticket.class);
                    if(ticket==null||!id.equals(ticket.id())||ticket.hashes()==null||ticket.size()<=0||
                        ticket.size()>MAX||ticket.partSize()!=PART)throw new IOException("Invalid upload manifest");
                }catch(IOException e){
                    org.slf4j.LoggerFactory.getLogger(Uploads.class).warn("Skipping unreadable transfer manifest {}",id);
                    continue;
                }
                sessions.put(id,new Session(ticket,Files.getLastModifiedTime(path).toMillis()));
                if(ticket.mediaId()!=null)clearParts(ticket);
            }
        }
        expire();
    }

    private static void removeFiles(Path dir) throws IOException {
        if(!Files.exists(dir))return;
        try(var files=Files.list(dir)){
            for(Path file:files.toList())Files.deleteIfExists(file);
        }
        Files.deleteIfExists(dir);
    }
    private Path dir(UUID id){return root.resolve(id.toString());}
    private Path part(UUID id,int n){return dir(id).resolve(n+".part");}
    private void clearParts(Ticket ticket) throws IOException {
        try(var parts=Files.newDirectoryStream(dir(ticket.id()),"*.part")){
            for(Path p:parts)Files.deleteIfExists(p);
        }
    }

    // Only publish a new manifest once its part has been fully written.
    private void save(Session session,Ticket ticket) throws IOException {
        Path dir=dir(ticket.id());
        Path tmp=dir.resolve("ticket.tmp");
        json.writeValue(tmp.toFile(),ticket);
        Files.move(tmp,dir.resolve("ticket.json"),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        session.ticket=ticket;
        session.touched=System.currentTimeMillis();
    }
    @Scheduled(fixedDelay=600000)
    void expire() throws IOException {
        for(Session s:sessions.values()){
            if(s.touched+TTL>System.currentTimeMillis())continue;
            synchronized(s){
                if(s.touched+TTL<=System.currentTimeMillis())discard(s);
            }
        }
    }
    private void discard(Session s) throws IOException {
        UUID id=s.ticket.id();
        removeFiles(dir(id));
        sessions.remove(id,s);
    }
    private Session require(UUID id){
        Session s=sessions.get(id);
        if(s==null)throw new ResponseStatusException(NOT_FOUND,"上传记录已失效，请重新选择文件。");
        return s;
    }

    @PostMapping
    synchronized Ticket start(@RequestBody Start start) throws IOException {
        String name=Objects.requireNonNullElse(start.name(),"");
        int dot=name.lastIndexOf('.');
        if(dot<1||name.length()>255||name.contains("/")||name.contains("\\")||
            !Set.of("mp4","mp3","m4a").contains(name.substring(dot+1).toLowerCase(Locale.ROOT)))
            throw new ResponseStatusException(BAD_REQUEST,"请选择 MP4、MP3 或 M4A 文件。");
        if(start.size()<1||start.size()>MAX)
            throw new ResponseStatusException(PAYLOAD_TOO_LARGE,"文件为空或超过 2 GB。");
        var pending=sessions.values().stream().map(s->s.ticket).filter(t->t.mediaId()==null).toList();
        long reserved=pending.stream().mapToLong(Ticket::size).sum();
        if(pending.size()>=8||reserved+start.size()>2*MAX||sessions.size()>=1024)
            throw new ResponseStatusException(CONFLICT,"本机待传空间已满，请完成或放弃之前的上传。");
        if(Files.getFileStore(root).getUsableSpace()<start.size()*2)
            throw new ResponseStatusException(INSUFFICIENT_STORAGE,"本机空间不足，请为分片和原文件保留空间。");
        var ticket=new Ticket(UUID.randomUUID(),name,start.size(),PART,Map.of(),null);
        var session=new Session(ticket,0);
        Files.createDirectory(dir(ticket.id()));
        save(session,ticket);
        sessions.put(ticket.id(),session);
        return ticket;
    }

    @GetMapping("/{id}")
    ResponseEntity<Ticket> status(@PathVariable UUID id){
        return ResponseEntity.ok().header("Cache-Control","no-store").body(require(id).ticket);
    }

    private static String hash(byte[] data){
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(data));}
        catch(NoSuchAlgorithmException e){throw new AssertionError(e);}
    }

    @PutMapping(value="/{id}/{index}",consumes="application/octet-stream")
    ResponseEntity<?> put(@PathVariable UUID id,@PathVariable int index,HttpServletRequest request) throws IOException {
        Session s=require(id);
        Ticket info=s.ticket;
        if(index<0||index>=info.parts())throw new ResponseStatusException(BAD_REQUEST,"分片序号无效。");
        int size=info.length(index);
        if(request.getContentLengthLong()!=size)throw new ResponseStatusException(BAD_REQUEST,"分片长度不符。");
        if(!buffers.tryAcquire())return ResponseEntity.status(429).header("Retry-After","1").body(Map.of("message","请稍后续传。"));
        try{
            byte[] bytes=request.getInputStream().readNBytes(size);
            String digest=hash(bytes);
            if(bytes.length!=size||!digest.equals(request.getHeader("X-Part-SHA256")))
                throw new ResponseStatusException(UNPROCESSABLE_ENTITY,"分片校验失败，请重试。");
            synchronized(s){
                require(id);
                Ticket t=s.ticket;
                String prior=t.hashes().get(index);
                if(prior!=null){
                    if(!prior.equals(digest))throw new ResponseStatusException(CONFLICT,"文件内容与之前的分片不符。");
                }else{
                    Path tmp=dir(id).resolve("part.tmp");
                    Files.write(tmp,bytes);
                    Files.move(tmp,part(id,index),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
                    var hashes=new HashMap<>(t.hashes());
                    hashes.put(index,digest);
                    save(s,new Ticket(id,t.name(),t.size(),t.partSize(),Map.copyOf(hashes),null));
                }
                return ResponseEntity.ok(Map.of("received",s.ticket.hashes().size()));
            }
        }finally{buffers.release();}
    }

    @PostMapping("/{id}/complete")
    ObjectNode complete(@PathVariable UUID id) throws Exception {
        Session s=require(id);
        synchronized(s){
            Ticket t=require(id).ticket;
            if(t.mediaId()!=null)return library.get(t.mediaId());
            if(t.hashes().size()!=t.parts())throw new ResponseStatusException(CONFLICT,"还有分片未传完。");
            if(!buffers.tryAcquire())throw new ResponseStatusException(SERVICE_UNAVAILABLE,"合并繁忙，请稍后重试。");
            try{
                int dot=t.name().lastIndexOf('.');
                ObjectNode media=library.store(out->{
                    for(int i=0;i<t.parts();i++){
                        Path p=part(id,i);
                        byte[] bytes=Files.exists(p)&&Files.size(p)==t.length(i)?Files.readAllBytes(p):new byte[0];
                        if(bytes.length!=t.length(i)||!hash(bytes).equals(t.hashes().get(i))){
                            var remaining=new HashMap<>(t.hashes());
                            remaining.remove(i);
                            save(s,new Ticket(id,t.name(),t.size(),t.partSize(),Map.copyOf(remaining),null));
                            throw new ResponseStatusException(CONFLICT,"分片损坏，点击继续即可补传。");
                        }
                        out.write(bytes);
                    }
                },t.name().substring(dot+1).toLowerCase(Locale.ROOT),t.name().substring(0,dot),"本地导入",System.currentTimeMillis());
                save(s,new Ticket(id,t.name(),t.size(),t.partSize(),t.hashes(),media.path("id").asText()));
                clearParts(t);
                return media;
            }finally{buffers.release();}
        }
    }

    @DeleteMapping("/{id}")
    ResponseEntity<Void> cancel(@PathVariable UUID id) throws IOException {
        Session s=sessions.get(id);
        if(s!=null)synchronized(s){discard(s);}
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> failure(ResponseStatusException e){
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",Objects.requireNonNullElse(e.getReason(),"上传未完成。")));
    }
}
