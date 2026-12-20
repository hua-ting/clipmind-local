package com.clipmind;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.io.*;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;

import static java.nio.charset.StandardCharsets.UTF_8;

@Component
final class LocalWorker {
    private final String python;
    private final Path models;
    private final ObjectMapper json;
    private Process searchProcess;
    private BufferedWriter queries;
    private BufferedReader results;
    private final ScheduledExecutorService watchdog = Executors.newSingleThreadScheduledExecutor();
    private final Set<Process> jobs = ConcurrentHashMap.newKeySet();

    LocalWorker(@Value("${clipmind.python}") String python, @Value("${clipmind.models}") String models, ObjectMapper json) {
        this.python=python;
        this.models=Path.of(models).toAbsolutePath().normalize();
        this.json=json;
    }

    private Process start(String mode, Path dir) throws IOException {
        var pb = new ProcessBuilder(python, "-X", "utf8", "-u", "worker/main.py",
                mode, dir.toString(), models.toString());
        pb.environment().put("HF_HUB_OFFLINE", "1");
        pb.environment().put("PYTHONDONTWRITEBYTECODE", "1");
        return pb.redirectError(ProcessBuilder.Redirect.INHERIT).start();
    }

    private static void stop(Process p) {
        if (p==null || !p.isAlive()) return;
        p.descendants().forEach(ProcessHandle::destroyForcibly);
        p.destroyForcibly();
    }

    void ingest(Path path, Consumer<Runnable> registerCancel, Consumer<String> progress) throws Exception {
        var p = start("ingest", path);
        jobs.add(p);
        registerCancel.accept(()->stop(p));
        var timeout=watchdog.schedule(() -> stop(p), 3, TimeUnit.HOURS);
        try (var lines=p.inputReader(UTF_8)) {
            String line;
            while ((line=lines.readLine())!=null) progress.accept(line);
            if (p.waitFor()!=0) throw new IOException("Media worker exited with "+p.exitValue());
        } finally {
            timeout.cancel(false);
            jobs.remove(p);
            stop(p);
        }
    }

    synchronized JsonNode search(Path root, List<String> ids, String query, int limit, String source) throws IOException {
        if (ids.isEmpty()) return json.createArrayNode();
        return exchange(root,Map.of("query",query,"ids",ids,"limit",limit,"source",source));
    }

    synchronized JsonNode semantic(Path root, String query,List<String> passages) throws IOException {
        if(passages.isEmpty() || !java.nio.file.Files.isDirectory(models.resolve("embed"))
            || !java.nio.file.Files.isRegularFile(Path.of("worker/main.py")))return json.createArrayNode();
        return exchange(root,Map.of("query",query,"passages",passages));
    }

    private JsonNode exchange(Path root,Map<String,?> request) throws IOException {
        if (searchProcess==null || !searchProcess.isAlive()) {
            searchProcess=start("serve",root);
            queries=searchProcess.outputWriter(UTF_8);
            results=searchProcess.inputReader(UTF_8);
        }
        var active=searchProcess;
        var timeout=watchdog.schedule(() -> stop(active), 60, TimeUnit.SECONDS);
        try {
            queries.write(json.writeValueAsString(request));
            queries.newLine();
            queries.flush();
            String answer=results.readLine();
            if (answer==null || !answer.startsWith("[")) throw new IOException("Query process unavailable");
            return json.readTree(answer);
        } catch (IOException e) {
            stop(active);
            throw e;
        } finally { timeout.cancel(false); }
    }

    @PreDestroy
    void close() {
        jobs.forEach(LocalWorker::stop);
        stop(searchProcess);
        watchdog.shutdownNow();
    }
}
