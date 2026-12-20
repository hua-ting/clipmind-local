package com.clipmind;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.web.server.ResponseStatusException;

import static org.junit.jupiter.api.Assertions.*;

class ApiTest {
    @Test void rejectsUnsupportedMedia() {
        var lib=new Library(".",null,null);
        assertThrows(ResponseStatusException.class,()->lib.upload(new MockMultipartFile("file","a.mov",null,new byte[]{1})));
        assertThrows(ResponseStatusException.class,()->lib.upload(new MockMultipartFile("file","a.mp4",null,new byte[0])));
        assertThrows(ResponseStatusException.class,()->lib.get("unknown"));
    }
    @Test void validatesQueriesBeforeLoadingModel() {
        var api=new Api(null);
        assertThrows(ResponseStatusException.class,()->api.search(" ",1));
        assertThrows(ResponseStatusException.class,()->api.search("a".repeat(301),12));
    }
}
