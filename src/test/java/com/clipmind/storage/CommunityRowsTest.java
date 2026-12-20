package com.clipmind.storage;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static com.clipmind.storage.CommunityRows.Section.*;

class CommunityRowsTest {
    final ObjectMapper mapper=new ObjectMapper();

    @Test void activityKeysAndVersionsAreLossless() throws Exception {
        var data=mapper.readTree("""
            {"packs":{"p":{"owner":"sue","versions":[{"title":"a"},{"title":"b"}]}} ,
             "people":{"sue":{"profile":{"published":false},"deck":{"pack/p/1/0":{"due":12345}}}}}
            """);
        var split=CommunityRows.split(HUB,data);
        assertEquals(5,split.rows.size());
        assertEquals(data,split.assemble());
        assertTrue(split.rows.containsKey(new CommunityRows.Key("activity","sue","deck/pack/p/1/0")));
    }

    @Test void preserveStepOrderAndFavorites() throws Exception {
        var list=mapper.readTree("""
            [{"id":"r","steps":[{"kind":"course","id":"photo"},{"kind":"course","id":"cut"}]}]
            """);
        assertEquals(list,CommunityRows.split(ROUTES,list).assemble());
        var saved=mapper.readTree("{\"joe\":[\"abc\",\"def\"]}");
        assertEquals(saved,CommunityRows.split(SAVED,saved).assemble());
    }

    @Test void rejectDuplicateAccountsAndInvalidLegacyShapes() throws Exception {
        var list=mapper.readTree("[{\"username\":\"sue\"},{\"username\":\"sue\"}]");
        assertThrows(IllegalArgumentException.class,()->CommunityRows.split(ACCOUNTS,list));
        assertThrows(IllegalArgumentException.class,()->CommunityRows.split(HUB,list));
    }
}
