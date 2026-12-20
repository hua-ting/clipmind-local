package com.clipmind;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ClassPathResource;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Only the container and disposable demo omit the native media worker. */
@RestController
@ConditionalOnProperty(name="clipmind.learning-only", havingValue="true")
class LearningEdition {
    private final String page;

    LearningEdition() throws IOException {
        page = new ClassPathResource("static/index.html").getContentAsString(StandardCharsets.UTF_8)
            .replace("<html lang=\"zh-CN\">", "<html lang=\"zh-CN\" data-studio=\"off\">");
    }

    @GetMapping(value={"/", "/index.html"}, produces="text/html;charset=UTF-8")
    String index() {
        return page;
    }
}
