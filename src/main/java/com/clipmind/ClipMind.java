package com.clipmind;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@org.springframework.scheduling.annotation.EnableScheduling
public class ClipMind {
    public static void main(String[] args) {
        SpringApplication.run(ClipMind.class, args);
    }
}
