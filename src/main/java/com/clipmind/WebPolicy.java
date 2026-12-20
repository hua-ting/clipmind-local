package com.clipmind;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.context.annotation.*;
import org.springframework.http.HttpMethod;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.AnonymousAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;
import java.io.IOException;
import java.util.*;

@Configuration
class WebPolicy {
    private static void fail(HttpServletResponse response,ObjectMapper mapper,int status,String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        mapper.writeValue(response.getOutputStream(),ApiErrors.body(status,message));
    }

    @Bean
    SecurityFilterChain policy(HttpSecurity http,ObjectMapper mapper,RequestLimits limits,
                               Governance governance,
                               @Value("${clipmind.learning-only:false}") boolean learningOnly) throws Exception {
        // The local API requires a non-simple same-origin header for every mutation, including login.
        var session=new OncePerRequestFilter() {
            protected void doFilterInternal(HttpServletRequest req,HttpServletResponse res,FilterChain chain)
                    throws IOException, ServletException {
                if(!Set.of("GET","HEAD","OPTIONS").contains(req.getMethod())
                        && (!"local".equals(req.getHeader("X-ClipMind")) ||
                        "cross-site".equals(req.getHeader("Sec-Fetch-Site")))) {
                    fail(res,mapper,403,"请从本机学习平台提交操作。");
                    return;
                }
                String name=CommunityAccounts.username(req);
                if(governance.disabled(name)) {
                    req.getSession(false).invalidate();
                    name="";
                }
                int retry=limits.retryAfter(req,name);
                if(retry>0){
                    res.setHeader("Retry-After",Integer.toString(retry));
                    fail(res,mapper,429,"操作频繁，请在 "+retry+" 秒后重试。");
                    return;
                }
                if(!name.isBlank()) {
                    var roles=new ArrayList<SimpleGrantedAuthority>();
                    roles.add(new SimpleGrantedAuthority("ROLE_LEARNER"));
                    if(governance.moderator(name))roles.add(new SimpleGrantedAuthority("ROLE_MODERATOR"));
                    var context=SecurityContextHolder.createEmptyContext();
                    context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(name,null,roles));
                    SecurityContextHolder.setContext(context);
                }
                chain.doFilter(req,res);
            }
        };
        return http.csrf(c -> c.ignoringRequestMatchers("/api/**"))
            .requestCache(c -> c.disable())
            .addFilterBefore(session,AnonymousAuthenticationFilter.class)
            .authorizeHttpRequests(a -> a
                .dispatcherTypeMatchers(DispatcherType.ASYNC,DispatcherType.ERROR).permitAll()
                .requestMatchers("/api/community/session/**").permitAll()
                .requestMatchers("/api/community/admin","/api/community/admin/**","/api/community/hub/moderate").hasRole("MODERATOR")
                .requestMatchers("/api/community/assistant/**","/api/community/analysis/**").authenticated()
                .requestMatchers(HttpMethod.GET,"/api/community/**").permitAll()
                .requestMatchers("/api/community/**").hasRole("LEARNER")
                .requestMatchers("/studio.html","/api/**").access((authentication, context) ->
                    new AuthorizationDecision(!learningOnly))
                .anyRequest().permitAll())
            .exceptionHandling(h -> h
                .authenticationEntryPoint((req,res,ex)->fail(res,mapper,401,"请先登录。"))
                .accessDeniedHandler((req,res,ex)->fail(res,mapper,403,"没有执行该操作的权限。")))
            .build();
    }
}
