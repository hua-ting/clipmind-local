package com.clipmind;

import java.io.IOException;
import java.util.Map;
import org.springframework.core.MethodParameter;
import org.springframework.http.*;
import org.springframework.http.converter.*;
import org.springframework.http.server.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice(basePackages="com.clipmind")
final class ApiErrors implements ResponseBodyAdvice<Object> {
    static Map<String,Object> body(int status,String message) {
        return Map.of("status",status,"code",HttpStatus.valueOf(status).name(),"message",message);
    }
    @ExceptionHandler({HttpMessageNotReadableException.class,MissingServletRequestParameterException.class,
        MethodArgumentTypeMismatchException.class,IllegalArgumentException.class})
    ResponseEntity<?> invalid(Exception e) {
        return ResponseEntity.badRequest().body(body(400,"请检查请求内容和参数格式。"));
    }
    @ExceptionHandler(IOException.class)
    ResponseEntity<?> unavailable() {
        return ResponseEntity.status(503).body(body(503,"读写失败，请检查本机服务后重试。"));
    }
    public boolean supports(MethodParameter p,Class<? extends HttpMessageConverter<?>> type){
        return org.springframework.http.converter.json.MappingJackson2HttpMessageConverter.class.isAssignableFrom(type);
    }
    public Object beforeBodyWrite(Object value,MethodParameter p,MediaType type,
        Class<? extends HttpMessageConverter<?>> converter,ServerHttpRequest request,ServerHttpResponse response){
        if(response instanceof ServletServerHttpResponse servlet) {
            int status=servlet.getServletResponse().getStatus();
            if(status>=400 && value instanceof Map<?,?> error && error.get("message") instanceof String message)
                return body(status,message);
        }
        return value;
    }
}
