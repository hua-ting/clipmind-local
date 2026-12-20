package com.clipmind;

import com.fasterxml.jackson.databind.*;
import org.springframework.stereotype.Service;
import java.io.*;
import java.util.*;
import java.util.regex.Pattern;

/** Fresh visibility-filtered corpus. Vector cache is internal to the local encoder process. */
@Service
final class KnowledgeSearch {
    record Source(String label,String link,String text) {}
    record Result(List<Source> sources,boolean semantic) {}
    private final Community notes;
    private final LearningHub hub;
    private final Library library;
    private final LocalWorker worker;
    private final Map<String,String> hints = new HashMap<>();
    private final List<Source> lessons=new ArrayList<>();
    private static final Pattern TOKEN=Pattern.compile("[a-z0-9_]+|[\\p{IsHan}]+");
    KnowledgeSearch(ObjectMapper mapper,Community notes,LearningHub hub,Library library,LocalWorker worker) throws IOException {
        this.notes=notes;this.hub=hub;this.library=library;this.worker=worker;
        try(var stream=KnowledgeSearch.class.getResourceAsStream("/catalog.json");
            var keys=KnowledgeSearch.class.getResourceAsStream("/search-terms.json")) {
            JsonNode metadata=mapper.readTree(keys);
            for(var course:mapper.readTree(stream)) {
                int i=0;
                for(var part:course.path("lessons")) {
                    String id=course.path("id").asText();
                    hints.put("#course/"+id+"/"+i,metadata.path(id).path(i).asText(""));
                    chunk(lessons,course.path("title").asText()+" · "+part.get(0).asText(),
                        "#course/"+course.get("id").asText()+"/"+i++,
                        part.get(1).asText()+"\n"+part.get(2).asText()+"\n"+part.get(3).asText());
                }
            }
        }
    }
    static void chunk(List<Source> out,String title,String url,String text) {
        for(int start=0;start<text.length();) {
            int end=Math.min(text.length(),start+360);
            if(end<text.length()) {
                int boundary=Math.max(text.lastIndexOf('。',end-1),text.lastIndexOf('\n',end-1));
                if(boundary>start+180)end=boundary+1;
                if(Character.isHighSurrogate(text.charAt(end-1)))end--;
            }
            String body=text.substring(start,end).strip();
            if(!body.isBlank())out.add(new Source(title,url,body));
            if(end==text.length())break;
            start=end-32;
        }
    }
    private static Map<String,Integer> terms(String text) {
        Map<String,Integer> words=new HashMap<>();
        var matcher=TOKEN.matcher(text.toLowerCase(Locale.ROOT));
        while(matcher.find()) {
            String w=matcher.group();
            if(w.charAt(0)<128)words.merge(w,1,Integer::sum);
            else for(int i=1;i<w.length();i++)words.merge(w.substring(i-1,i+1),1,Integer::sum);
        }
        return words;
    }
    private static class Candidate {
        final Source source;
        final Map<String,Integer> words;
        final String passage;
        double lexical,cosine,score;
        Candidate(Source source, String hint) {
            this.source=source;
            // Metadata expands recall only. Never put editorial terms into cited text.
            passage=source.label+" "+hint+" "+source.text;
            words=terms(passage);
        }
    }

    private static Map<String,Integer> characters(String text) {
        var counts=new HashMap<String,Integer>();
        text.codePoints().filter(c->Character.UnicodeScript.of(c)==Character.UnicodeScript.HAN)
            .forEach(c->counts.merge(Character.toString(c),1,Integer::sum));
        return counts;
    }

    private boolean embeddings(String query, List<Candidate> docs) {
        // Independent of lexical rank. Bound IPC batches and avoid thrashing the encoder cache.
        if (docs.size()>1024) return false;
        for (int start=0; start<docs.size(); start+=128) {
            var batch=docs.subList(start,Math.min(start+128,docs.size()));
            try {
                var scores=worker.semantic(library.root,query,batch.stream().map(c->c.passage).toList());
                if(scores.size()!=batch.size())return false;
                for(int i=0;i<scores.size();i++)batch.get(i).cosine=scores.get(i).asDouble();
            } catch(IOException unavailable) {
                return false;
            }
        }
        return true;
    }

    private static Result rank(String query,List<Candidate> docs,boolean semantic) {
        String cleaned=query.replaceAll("怎么办|怎么|如何|为什么|可以|什么|一个|怎样|请问|应该|这个|一下|时候|我想|有没有|哪些|才能|哪里"," ");
        var strong=terms(cleaned).keySet();
        var weak=characters(cleaned).keySet();
        var frequency=new HashMap<String,Integer>();
        for(var d:docs) {
            characters(d.passage).forEach(d.words::put);
            for(var word:d.words.keySet())frequency.merge(word,1,Integer::sum);
        }
        double avg=docs.stream().mapToInt(d->d.words.size()).average().orElse(1)+1;
        var queryTerms=new HashSet<>(strong);
        queryTerms.addAll(weak);
        for(var d:docs) {
            if(!semantic)d.cosine=0;
            double length=1.2*(.25+.75*d.words.size()/avg);
            int pairs=0;
            for(String k:queryTerms) {
                int tf=d.words.getOrDefault(k,0);
                if(tf==0)continue;
                boolean pair=strong.contains(k);
                if(pair)pairs++;
                double idf=Math.log((docs.size()+1.0)/(frequency.get(k)+.5));
                d.lexical+=(pair?1:.24)*idf*tf*2.2/(tf+length);
            }
            // A single incidental overlap in a long question is weak evidence.
            boolean literal=pairs>0 && (strong.size()<=3 || pairs>=2 || (docs.size()<=8 && d.lexical>=1.2) || d.lexical>=6);
            if(!literal && d.cosine<.55)continue;
            // Reward independent terms, not just a rare repeated token.
            double coverage=Math.min(1,pairs/(double)Math.max(1,Math.min(5,strong.size())));
            d.score=d.lexical/(d.lexical+6)+.32*coverage+Math.max(0,d.cosine-.28)*1.2;
        }
        docs.sort(Comparator.comparingDouble((Candidate d)->d.score).reversed());
        var hits=new LinkedHashMap<String,Source>();
        for(var d:docs) {
            if(d.score<=0)break;
            hits.putIfAbsent(d.source.link,d.source);
            if(hits.size()==4)break;
        }
        return new Result(List.copyOf(hits.values()),semantic);
    }

    private List<Source> corpus(String scope) {
        var docs=new ArrayList<Source>();
        for(var l:lessons) if(scope.equals("all")||l.link.startsWith("#course/"+scope+"/"))docs.add(l);
        for(var n:notes.publishedNotes()) {
            if(!scope.equals("all")&&!scope.equals(n.course()))continue;
            String link=n.course().startsWith("external-")?"#recommendations/"+n.course().substring(9):"#course/"+n.course();
            chunk(docs,"共享笔记 · "+n.author(),link+"/note/"+n.id(),n.currentRevision().summary());
        }
        hub.publicPacks().forEach((id,p)->{
            if(!scope.equals("all")&&!scope.equals(p.path("course").asText()))return;
            int version=p.path("versions").size();
            var content=p.path("versions").get(version-1);
            String link="#pack/"+id;
            String title=content.path("title").asText()+" · v"+version;
            chunk(docs,title,link,content.path("summary").asText());
            int i=0;
            for(var part:content.path("chapters")) {
                var text=new StringJoiner("\n");
                for(String field:List.of("note","faq","exercise","answer","solution"))
                    if(!part.path(field).asText().isBlank())text.add(part.get(field).asText());
                chunk(docs,title+" · "+part.path("name").asText(),link+"/"+i++,text.toString());
            }
        });
        return docs;
    }
    Result find(String query,String scope) throws IOException {
        if("media".equals(scope)) {
            List<Source> hits=new ArrayList<>();
            for(var h:library.search(query,8,"all")) {
                if(h.path("score").asDouble()<.52)continue;
                String id=h.path("id").asText();
                int time=(int)h.path("start").asDouble();
                String label=library.get(id).path("title").asText()+" · "+time/60+":"+String.format("%02d",time%60);
                hits.add(new Source(label,"/?media="+id+"&t="+time,h.path("text").asText()));
                if(hits.size()==4)break;
            }
            return new Result(hits,true);
        }
        var docs=new ArrayList<Candidate>();
        for(var source:corpus(scope))docs.add(new Candidate(source,hints.getOrDefault(source.link,"")));
        return rank(query,docs,!docs.isEmpty() && embeddings(query,docs));
    }
}
