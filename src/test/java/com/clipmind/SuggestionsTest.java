package com.clipmind;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class SuggestionsTest {
    @Test void onlyRecommendsNewCoursesWithEnoughSimilarReaders(){
        var photo=new AccountProgress.Bookmark(true,1);
        var mine=new AccountProgress.Progress(Map.of(),Map.of(),Map.of("photo",photo),Map.of());
        var other=new AccountProgress.Progress(Map.of(),Map.of(),Map.of("photo",photo,"cut",photo),Map.of());
        var users=new HashMap<>(Map.of("me",mine,"a",other,"b",other));
        assertTrue(AccountProgress.suggestions(users,"me").isEmpty());
        users.put("c",other);
        assertEquals(Set.of("cut"),AccountProgress.suggestions(users,"me").keySet());
        assertTrue(AccountProgress.suggestions(users,"new").isEmpty());
    }
}
