package com.clipmind.storage;

import com.clipmind.storage.CommunityRows.Section;
import com.fasterxml.jackson.databind.*;
import org.springframework.beans.factory.annotation.*;
import org.springframework.stereotype.Component;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.sql.*;
import java.util.*;

@Component
public final class CommunityStore {
    private final ObjectMapper json;
    private final String url;
    private final EnumMap<Section, CommunityRows> snapshot=new EnumMap<>(Section.class);
    private final EnumMap<Section, Long> versions=new EnumMap<>(Section.class);
    private static final List<String> SCRIPTS=List.of("V001__community.sql","V002__note_votes.sql","V003__governance.sql");

    public CommunityStore(ObjectMapper mapper) {json=mapper;url=null;}

    @Autowired
    public CommunityStore(ObjectMapper mapper,@Value("${clipmind.data}") String library,
                          @Value("${clipmind.community-store}") String mode) throws IOException {
        json=mapper;
        if("files".equals(mode)) {url=null;return;}
        if(!"postgres".equals(mode))throw new IOException("Unknown community store");
        url=System.getenv().getOrDefault("CLIPMIND_JDBC_URL","jdbc:postgresql://127.0.0.1:"+
            System.getenv().getOrDefault("PGPORT","18741")+"/postgres?connectTimeout=5&socketTimeout=30");
        try(Connection c=connect()) {
            c.setAutoCommit(false);
            try {
                initialize(c,Path.of(library).toAbsolutePath().getParent());
                c.commit();
            } catch(Exception ex) {
                c.rollback();
                throw new IOException("Community migration rolled back. Check schema and previous files.",ex);
            }
        } catch(SQLException ex) {throw new IOException("Community database unavailable",ex);}
    }

    public boolean database(){return url!=null;}
    public Connection connect() throws SQLException {
        return DriverManager.getConnection(url,System.getenv("PGUSER"),System.getenv("PGPASSWORD"));
    }

    private static byte[] resource(String name) throws IOException {
        try(var in=CommunityStore.class.getResourceAsStream("/"+name)) {
            if(in==null) throw new FileNotFoundException(name);
            return in.readAllBytes();
        }
    }
    private void initialize(Connection c,Path directory) throws Exception {
        try(var s=c.createStatement()) {
            s.execute("SELECT pg_advisory_xact_lock(702132451)");
            s.execute("CREATE SCHEMA IF NOT EXISTS community");
            s.execute("CREATE TABLE IF NOT EXISTS community.migration (version text PRIMARY KEY, digest text NOT NULL, applied_at timestamptz DEFAULT now())");
            for(String script:SCRIPTS) {
                byte[] bytes=new String(resource("db/"+script),java.nio.charset.StandardCharsets.UTF_8)
                    .replace("\r\n","\n").getBytes(java.nio.charset.StandardCharsets.UTF_8);
                String hash=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
                try(var version=c.prepareStatement("SELECT digest FROM community.migration WHERE version=?")) {
                    version.setString(1,script);
                    try(var found=version.executeQuery()) {
                        if(found.next()) {
                            if(!hash.equals(found.getString(1)))throw new IOException("Migration checksum changed: "+script);
                            continue;
                        }
                    }
                }
                s.execute(new String(bytes,java.nio.charset.StandardCharsets.UTF_8));
                try(var mark=c.prepareStatement("INSERT INTO community.migration(version,digest) VALUES (?,?)")) {
                    mark.setString(1,script);
                    mark.setString(2,hash);
                    mark.executeUpdate();
                }
            }
        }
        try(var insert=c.prepareStatement("INSERT INTO community.course AS existing VALUES(?,?,?,?::jsonb) "+
            "ON CONFLICT(id) DO UPDATE SET title=excluded.title,category=excluded.category,content=excluded.content "+
            "WHERE (existing.title,existing.category,existing.content) IS DISTINCT FROM "+
            "(excluded.title,excluded.category,excluded.content)")) {
            for(JsonNode course:json.readTree(resource("catalog.json"))) {
                insert.setString(1,course.path("id").asText());
                insert.setString(2,course.path("title").asText());
                insert.setString(3,course.path("category").asText());
                insert.setString(4,json.writeValueAsString(course));
                insert.addBatch();
            }
            insert.executeBatch();
        }
        for(Section section:Section.values()) {
            try(var seed=c.prepareStatement("INSERT INTO community.revision(section) VALUES (?) ON CONFLICT DO NOTHING")) {
                seed.setString(1,section.name());
                Path old=directory.resolve(section.file);
                if(seed.executeUpdate()==1 && Files.exists(old)) {
                    var initial=CommunityRows.split(section,json.readTree(old.toFile()));
                    initial.save(c,CommunityRows.split(section,section.empty()),json);
                }
            }
            try(var q=c.prepareStatement("SELECT generation FROM community.revision WHERE section=? FOR UPDATE")) {
                q.setString(1,section.name());
                try(var r=q.executeQuery()){r.next();versions.put(section,r.getLong(1));}
            }
            snapshot.put(section,CommunityRows.load(c,section,json));
        }
    }

    public synchronized byte[] read(Path file) throws IOException {
        Section section=Section.of(file.getFileName().toString());
        if(database())return json.writeValueAsBytes(snapshot.get(section).assemble());
        return Files.exists(file)?Files.readAllBytes(file):json.writeValueAsBytes(section.empty());
    }

    public synchronized void write(Path file,Object value) throws IOException {
        if(!database()) {atomic(file,json.writeValueAsBytes(value));return;}
        Section section=Section.of(file.getFileName().toString());
        var next=CommunityRows.split(section,json.valueToTree(value));
        try(var c=connect()) {
            c.setAutoCommit(false);
            try(var lock=c.prepareStatement("UPDATE community.revision SET generation=generation+1 WHERE section=? AND generation=?")) {
                lock.setString(1,section.name());
                lock.setLong(2,versions.get(section));
                if(lock.executeUpdate()!=1)throw new IOException("Database updated by another instance. Restart to refresh.");
                next.save(c,snapshot.get(section),json);
                c.commit();
            } catch(Exception e) {c.rollback();throw e;}
            versions.put(section,versions.get(section)+1);
            snapshot.put(section,next);
        } catch(SQLException ex){throw new IOException("Community update rolled back",ex);}
    }

    private static void atomic(Path file,byte[] value) throws IOException {
        Files.createDirectories(file.getParent());
        var tmp=Files.createTempFile(file.getParent(),"community-",".tmp");
        try {
            Files.write(tmp,value);
            Files.move(tmp,file,StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        } finally {Files.deleteIfExists(tmp);}
    }

    /** Maintenance entry point. Startup import never replaces an existing section. */
    public static void main(String[] args) throws IOException {
        if(args.length<1 || args.length>2)throw new IllegalArgumentException("library [new-export-directory]");
        var db=new CommunityStore(new ObjectMapper().findAndRegisterModules(),args[0],"postgres");
        Path out=args.length==2?Files.createDirectory(Path.of(args[1])):null;
        for(var section:Section.values()) {
            System.out.println(section.file+" rows="+db.snapshot.get(section).rows.size());
            if(out!=null)atomic(out.resolve(section.file),db.read(out.resolve(section.file)));
        }
    }
}
