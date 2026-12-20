package com.clipmind;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.text.Normalizer;
import java.util.*;

final class CourseIdentity {
    static final String RECIPE="chapter-v1";
    private CourseIdentity(){}
    static String canonical(String source) {
        URI uri=URI.create(source).normalize();
        String host=uri.getHost().toLowerCase(Locale.ROOT);
        String path=uri.getRawPath();
        if(host.matches("(www\\.|m\\.)?(bilibili\\.com|youtube\\.com)"))
            host=host.replaceFirst("^(www|m)\\.","");
        boolean video=Set.of("youtube.com","youtu.be","bilibili.com").contains(host);
        var query=new ArrayList<String>();
        if(uri.getRawQuery()!=null)for(String pair:uri.getRawQuery().split("&")) {
            String name=pair.split("=",2)[0].toLowerCase(Locale.ROOT);
            if(name.startsWith("utm_") || Set.of("fbclid","gclid","spm_id_from","share_source").contains(name))continue;
            if(video&&Set.of("t","start").contains(name))continue;
            if(!pair.isBlank())query.add(pair);
        }
        if(host.equals("youtu.be")&&path.matches("/[a-zA-Z0-9_-]+/?")) {
            query.add("v="+path.substring(1).replace("/",""));
            path="/watch";
            host="youtube.com";
        }
        Collections.sort(query);
        return "https://"+host+(path.isEmpty()?"/":path)+(query.isEmpty()?"":"?"+String.join("&",query));
    }

    static String fingerprint(String source,String text,String image) {
        String normalized=Normalizer.normalize(text.replace("\r\n","\n").replace('\r','\n').strip(),Normalizer.Form.NFC);
        try {
            var hash=MessageDigest.getInstance("SHA-256");
            for(String field:List.of(RECIPE,source,normalized,image)) {
                byte[] bytes=field.getBytes(StandardCharsets.UTF_8);
                hash.update(java.nio.ByteBuffer.allocate(4).putInt(bytes.length).array());
                hash.update(bytes);
            }
            return HexFormat.of().formatHex(hash.digest());
        } catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
    }
}
