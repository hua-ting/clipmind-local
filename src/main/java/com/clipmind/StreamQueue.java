package com.clipmind;

import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.*;
import org.slf4j.*;
import redis.clients.jedis.Jedis;
import redis.clients.jedis.StreamEntryID;
import redis.clients.jedis.exceptions.JedisDataException;
import redis.clients.jedis.params.*;
import redis.clients.jedis.resps.StreamEntry;

/**
 * One local consumer per library. A pending outbox record is retired only
 * when the corresponding delivery acquires its SQL lease. Redis is disposable.
 */
final class StreamQueue implements AutoCloseable {
    interface Processor { void process(String id, Consumer<Runnable> registerCancel) throws Exception; }

    // Scoped to one attempt. A delayed heartbeat must never stop the next process.
    static final class Lease {
        final UUID token = UUID.randomUUID();
        private boolean lost;
        private Runnable stop;
        synchronized void attach(Runnable action) {
            if(lost) action.run();
            else stop=action;
        }
        synchronized void revoke() {
            if(lost)return;
            lost=true;
            if(stop!=null)stop.run();
        }
    }
    private static final Logger log=LoggerFactory.getLogger(StreamQueue.class);
    private static final String STREAM="clipmind:media:v1", GROUP="ingest";
    private final ScheduledExecutorService pool=Executors.newScheduledThreadPool(2);
    private final String consumer=UUID.randomUUID().toString();
    private final Processor process;
    private final BiConsumer<String,String> notify;
    private final Predicate<String> known;
    private final String url;
    private volatile boolean closing;
    private volatile boolean online;
    private volatile String active;
    private volatile Lease current;

    StreamQueue(Processor process, BiConsumer<String,String> notify, Predicate<String> known) {
        this.process=process;
        this.notify=notify;
        this.known=known;
        url=System.getenv().getOrDefault("CLIPMIND_JDBC_URL","jdbc:postgresql://127.0.0.1:"+
                System.getenv("PGPORT")+"/postgres?connectTimeout=4&socketTimeout=10");
    }

    private Connection connect() throws SQLException {
        return DriverManager.getConnection(url,System.getenv("PGUSER"),System.getenv("PGPASSWORD"));
    }

    private static int change(Connection c,String sql,Object... values) throws SQLException {
        try(var p=c.prepareStatement(sql)) {
            for(int i=0;i<values.length;i++) p.setObject(i+1,values[i]);
            return p.executeUpdate();
        }
    }

    private static void transaction(Connection c,SqlAction action) throws SQLException {
        c.setAutoCommit(false);
        try {
            action.run();
            c.commit();
        } catch (SQLException | RuntimeException e) {
            c.rollback();
            throw e;
        } finally {c.setAutoCommit(true);}
    }
    private interface SqlAction {void run() throws SQLException;}

    Map<String,String> unfinished() throws SQLException {
        var jobs=new HashMap<String,String>();
        try(var db=connect(); var p=db.prepareStatement(
                "SELECT media_id,state FROM clipmind.job WHERE state<>'DONE'"); var rows=p.executeQuery()){
            while(rows.next())jobs.put(rows.getString(1),rows.getString(2));
        }
        return jobs;
    }

    void submit(String id,boolean manual) {
        try(var db=connect()) {
            transaction(db,()->{
                change(db,"""
                    INSERT INTO clipmind.job(media_id) VALUES(?)
                    ON CONFLICT(media_id) DO UPDATE SET state='WAIT',attempt=0,
                    lease=NULL,expires=NULL,updated=now(),available=now(),error=NULL
                    WHERE job.state='DONE' OR (job.state='DEAD' AND ?)
                    """,id,manual);
                change(db,"""
                    INSERT INTO clipmind.outbox(media_id,due)
                    SELECT media_id,available FROM clipmind.job WHERE media_id=? AND state='WAIT'
                    ON CONFLICT DO NOTHING
                    """,id);
            });
            try(var p=db.prepareStatement("SELECT state FROM clipmind.job WHERE media_id=?")) {
                p.setString(1,id);
                try(var r=p.executeQuery()) {
                    if(r.next() && r.getString(1).equals("DEAD")) notify.accept(id,"FAILED");
                }
            }
        } catch(SQLException e) { throw new IllegalStateException("任务没有持久化",e); }
    }

    void start(){
        pool.scheduleWithFixedDelay(this::heartbeat,3,3,TimeUnit.SECONDS);
        pool.submit(this::loop);
    }

    private void heartbeat(){
        var attempt=current;
        if(attempt==null)return;
        try(var db=connect()){
            int changed=change(db,"UPDATE clipmind.job SET expires=now()+interval '20 seconds' WHERE lease=? AND state='RUN' AND expires>now()",attempt.token);
            if(changed==0 && current==attempt)attempt.revoke();
        }catch(SQLException e){log.warn("Task lease renewal failed",e);}
    }

    private Jedis broker(){
        var j=new Jedis(System.getenv("CLIPMIND_REDIS_HOST"),
                Integer.parseInt(System.getenv().getOrDefault("CLIPMIND_REDIS_PORT","18751")),3500);
        try{
            String pass=System.getenv("CLIPMIND_REDIS_PASSWORD");
            if(pass!=null)j.auth(pass);
            try { j.xgroupCreate(STREAM,GROUP,new StreamEntryID("0-0"),true); }
            catch(JedisDataException e){ if(!e.getMessage().contains("BUSYGROUP"))throw e; }
            return j;
        }catch(RuntimeException e){j.close();throw e;}
    }
    private void publish(Connection db,Jedis j) throws SQLException {
        // Reconstruct the outbox after an abandoned lease, even if Redis lost every key.
        var exhausted=new ArrayList<String>();
        transaction(db,()->{
            try(var p=db.prepareStatement("""
                UPDATE clipmind.job SET state='DEAD',lease=NULL,expires=NULL,error='INTERRUPTED',updated=now()
                WHERE state='RUN' AND expires<=now() AND attempt>=3 RETURNING media_id
                """);var rows=p.executeQuery()){
                while(rows.next())exhausted.add(rows.getString(1));
            }
            change(db,"""
                WITH stale AS (
                    UPDATE clipmind.job SET state='WAIT',
                        lease=NULL,expires=NULL,error='INTERRUPTED',updated=now()
                    WHERE state='RUN' AND expires<=now() AND attempt<3 RETURNING media_id
                ) INSERT INTO clipmind.outbox(media_id) SELECT media_id FROM stale
                  ON CONFLICT DO NOTHING
                """);
            try(var p=db.prepareStatement("""
                SELECT media_id FROM clipmind.outbox WHERE due<=now() ORDER BY due LIMIT 16
                FOR UPDATE SKIP LOCKED
                """);var rows=p.executeQuery()){
                while(rows.next()){
                    String id=rows.getString(1);
                    if(known.test(id))j.xadd(STREAM,StreamEntryID.NEW_ENTRY,Map.of("media",id));
                    change(db,"UPDATE clipmind.outbox SET due=now()+interval '6 seconds' WHERE media_id=?",id);
                }
            }
        });
        for(String id:exhausted)if(known.test(id))notify.accept(id,"FAILED");
    }

    private int claim(Connection db,String id,UUID lease) throws SQLException {
        int[] result={0};
        transaction(db,()->{
            try(var p=db.prepareStatement("""
                UPDATE clipmind.job SET state='RUN',attempt=attempt+1,lease=?,
                    expires=now()+interval '20 seconds',updated=now()
                WHERE media_id=? AND state='WAIT' AND available<=now()
                RETURNING attempt
                """)){
                p.setObject(1,lease);p.setString(2,id);
                try(var r=p.executeQuery()){if(r.next())result[0]=r.getInt(1);}
            }
            if(result[0]>0)change(db,"DELETE FROM clipmind.outbox WHERE media_id=?",id);
        });
        return result[0];
    }
    private void dispatch(Connection db,Jedis j,StreamEntry msg) throws SQLException {
        String id=msg.getFields().get("media");
        var handle=new Lease();
        UUID lease=handle.token;
        int attempt=id!=null && known.test(id)?claim(db,id,lease):0;
        if(attempt>0){
            current=handle;active=id;
            try{
                boolean success=false;
                try {process.process(id,handle::attach);success=true;}
                catch(Exception e){log.warn("Media {} attempt {} failed",id,attempt,e);}
                if(closing)return;
                String next=success?"DONE":attempt>=3?"DEAD":"WAIT";
                int delay=next.equals("WAIT")?(1<<attempt):0;
                transaction(db,()->{
                    int changed=change(db,"""
                        UPDATE clipmind.job SET state=?,lease=NULL,expires=NULL,
                        available=now()+make_interval(secs=>?),updated=now(),error=?
                        WHERE media_id=? AND lease=? AND state='RUN' AND expires>now()
                        """,next,delay,next.equals("DONE")?null:"PROCESSING_ERROR",id,lease);
                    if(changed!=1)throw new SQLException("Lease changed");
                    if(next.equals("WAIT"))change(db,"""
                        INSERT INTO clipmind.outbox(media_id,due) VALUES(?,now()+make_interval(secs=>?))
                        ON CONFLICT(media_id) DO UPDATE SET due=excluded.due
                        """,id,delay);
                });
                notify.accept(id,switch(next){case "DONE" -> "READY"; case "DEAD" -> "FAILED"; default -> "RETRY";});
            } finally {current=null;active=null;}
        }
        j.xack(STREAM,GROUP,msg.getID());
        j.xdel(STREAM,msg.getID());
    }
    private void loop(){
        while(!closing){
            try(var db=connect();var j=broker()){
                online=true;
                while(!closing){
                    publish(db,j);
                    var old=j.xautoclaim(STREAM,GROUP,consumer,21000,new StreamEntryID("0-0"),new XAutoClaimParams().count(1));
                    if(!old.getValue().isEmpty()){dispatch(db,j,old.getValue().getFirst());continue;}
                    var batches=j.xreadGroup(GROUP,consumer,new XReadGroupParams().count(1).block(1000),
                            Map.of(STREAM,StreamEntryID.XREADGROUP_UNDELIVERED_ENTRY));
                    if(batches!=null) for(var b:batches)for(var msg:b.getValue())dispatch(db,j,msg);
                }
            } catch(Exception e){
                online=false;
                if(!closing)log.warn("Queue reconnect: {}",e.getMessage());
                try{Thread.sleep(1600);}catch(InterruptedException ex){return;}
            }
        }
    }
    Map<String,Object> stats(){
        var jobs=new ArrayList<Map<String,Object>>();
        try(var db=connect();var p=db.prepareStatement("""
            SELECT media_id,state,attempt,coalesce(error,''),updated FROM clipmind.job ORDER BY updated DESC
            """);var r=p.executeQuery()){
            while(r.next())if(known.test(r.getString(1))){
                jobs.add(Map.of("id",r.getString(1),"state",r.getString(2),"attempt",r.getInt(3),
                    "error",r.getString(4),"updated",r.getTimestamp(5).toInstant().toString()));
            }
        }catch(SQLException e){throw new IllegalStateException("任务库不可用",e);}
        return Map.of("driver","streams","online",online,"active",Objects.toString(active,""),"jobs",jobs);
    }
    public void close(){
        closing=true;
        var attempt=current;
        if(attempt!=null)attempt.revoke();
        pool.shutdownNow();
    }
}
