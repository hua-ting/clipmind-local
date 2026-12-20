package com.clipmind;

import com.clipmind.storage.CommunityStore;
import org.springframework.beans.factory.annotation.Autowired;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.io.IOException;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/community")
final class CommunityAccounts {
    record Account(String username, String salt, String hash, long created, long run, String group) {}
    record Enrollment(long created,long run,String group) {}

    synchronized Enrollment enrollment(String user) {
        var account=accounts.get(user);
        return account==null?null:new Enrollment(account.created(),account.run(),account.group());
    }

    synchronized Map<String,Enrollment> enrollments() {
        var values=new HashMap<String,Enrollment>();
        accounts.keySet().forEach(name->values.put(name,enrollment(name)));
        return values;
    }

    private final ObjectMapper json;
    private final Path file;
    private final Map<String, Account> accounts = new HashMap<>();
    private final SecureRandom random = new SecureRandom();

    private final CommunityStore store;

    CommunityAccounts(ObjectMapper json, String data) throws IOException {
        this(json, data, new CommunityStore(json));
    }

    @Autowired
    CommunityAccounts(ObjectMapper json, @Value("${clipmind.data}") String data, CommunityStore store) throws IOException {
        this.store = store;
        this.json = json;
        file = Path.of(data).toAbsolutePath().resolveSibling("community-accounts.json");
        for (Account account : json.readValue(store.read(file), Account[].class))
            accounts.put(account.username(), account);
    }

    static String username(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        return session != null && session.getAttribute("communityAccount") instanceof String user ? user : "";
    }

    @Autowired private Governance governance;
    synchronized java.util.List<String> names() { return accounts.keySet().stream().sorted().toList(); }

    @GetMapping("/session")
    ResponseEntity<?> session(HttpServletRequest request) {
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(Map.of("username", username(request)));
    }

    @PostMapping(value="/session/logout", headers="X-ClipMind=local")
    ResponseEntity<?> logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
        return ResponseEntity.noContent().build();
    }

    @PostMapping(value="/session/{action:register|login}", headers="X-ClipMind=local")
    synchronized ResponseEntity<?> authenticate(@PathVariable String action, @RequestBody JsonNode body,
                                                HttpServletRequest request) throws GeneralSecurityException {
        String username = body.path("username").asText("").strip().toLowerCase(Locale.ROOT);
        String password = body.path("password").asText("");
        if (!body.path("username").isTextual() || !body.path("password").isTextual()
            || !username.matches("[a-z0-9_]{3,24}") || password.length() < 10 || password.length() > 128) {
            return Community.error(400, "用户名使用 3 至 24 个字母、数字或下划线，密码须为 10 至 128 个字符。");
        }

        Account account = accounts.get(username);
        if ("register".equals(action)) {
            if (account != null) return Community.error(409, "该用户名已注册。");
            if (accounts.size() >= 500) return Community.error(409, "本机账号已达上限。");
            byte[] salt = random.generateSeed(16);
            long run=governance==null?0:governance.activeRun();
            account = new Account(username, Base64.getEncoder().encodeToString(salt),
                Base64.getEncoder().encodeToString(derive(password, salt)),System.currentTimeMillis(),run,
                run==0?"":random.nextBoolean()?"A":"B");
            Map<String, Account> updated = new HashMap<>(accounts);
            updated.put(username, account);
            try {
                store.write(file, updated.values());
            } catch (IOException e) {
                return Community.error(503, "账号保存失败，请稍后重试。");
            }
            accounts.put(username, account);
        } else {
            byte[] salt = account == null ? new byte[16] : Base64.getDecoder().decode(account.salt());
            byte[] calculated = derive(password, salt);
            if (account == null || !MessageDigest.isEqual(calculated, Base64.getDecoder().decode(account.hash())))
                return Community.error(401, "用户名或密码不正确。");
        }

        if(governance!=null && governance.disabled(username)) return Community.error(403,"账号已停用，请联系管理员。");
        HttpSession old = request.getSession(false);
        if (old != null) old.invalidate();
        HttpSession session = request.getSession(true);
        session.setAttribute("communityAccount", username);
        session.setMaxInactiveInterval(8 * 60 * 60);
        return ResponseEntity.ok().header("Cache-Control", "no-store").body(Map.of("username", username));
    }

    private static byte[] derive(String password, byte[] salt) throws GeneralSecurityException {
        char[] characters = password.toCharArray();
        PBEKeySpec spec = new PBEKeySpec(characters, salt, 600_000, 256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } finally {
            spec.clearPassword();
            Arrays.fill(characters, '\0');
        }
    }
}
