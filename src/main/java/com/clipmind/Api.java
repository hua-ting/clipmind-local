package com.clipmind;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.springframework.core.io.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.*;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.nio.file.*;
import java.util.*;

@RestController
@RequestMapping("/api")
final class Api {
    private final Library library;
    Api(Library library) { this.library=library; }

    @GetMapping("/media")
    List<ObjectNode> list() { return library.all(); }

    @PostMapping(value="/media",headers="X-ClipMind=local")
    ObjectNode upload(@RequestParam("file") MultipartFile file) throws Exception {return library.upload(file);}

    @PostMapping(value="/media/{id}/retry",headers="X-ClipMind=local")
    ObjectNode retry(@PathVariable String id) throws IOException {return library.retry(id);}

    @GetMapping("/media/{id}/stream")
    ResponseEntity<Resource> play(@PathVariable String id) {
        String filename=library.get(id).path("file").asText();
        String mime=filename.endsWith(".mp4") ? "video/mp4" : filename.endsWith(".mp3") ? "audio/mpeg" : "audio/mp4";
        return resource(id,filename,mime);
    }
    @GetMapping("/media/{id}/transcript")
    ResponseEntity<Resource> transcript(@PathVariable String id) {
        library.get(id);
        return resource(id,"transcript.json","application/json");
    }
    @GetMapping("/media/{id}/frames/{second}")
    ResponseEntity<Resource> frame(@PathVariable String id,@PathVariable int second) {
        library.get(id);
        return resource(id,"frames/"+second+".jpg","image/jpeg");
    }
    private ResponseEntity<Resource> resource(String id,String name,String type) {
        Path file=library.root.resolve(id).resolve(name);
        if(!Files.isRegularFile(file)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(type)).body(new FileSystemResource(file));
    }
    @GetMapping("/media/{id}/screen")
    ResponseEntity<Resource> screen(@PathVariable String id) {
        library.get(id);
        return resource(id,"screen.json","application/json");
    }
    @GetMapping("/tasks")
    Map<String,Object> tasks(){ return library.tasks(); }

    JsonNode search(String q,int limit) throws IOException {return search(q,limit,"all");}
    @GetMapping("/search")
    JsonNode search(@RequestParam String q,@RequestParam(defaultValue="12") int limit,
                    @RequestParam(defaultValue="all") String source) throws IOException {
        if(!Set.of("all","speech","screen").contains(source)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        String text=q.strip();
        if(text.isBlank()||text.length()>300) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"搜索词应为 1 到 300 个字符");
        return library.search(text,Math.clamp(limit,1,40),source);
    }
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<?> large() {return ResponseEntity.status(413).body(Map.of("message","单个文件不能超过 2 GB"));}
    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<?> invalid(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("message",Objects.requireNonNullElse(e.getReason(),"资源不可用")));
    }
}
