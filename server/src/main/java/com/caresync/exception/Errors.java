package com.caresync.exception;

import java.util.Map;
import org.springframework.dao.*;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice
public class Errors {
  private ResponseEntity<?> error(int status, String message) {
    return ResponseEntity.status(status).body(Map.of("error", message));
  }

  @ExceptionHandler(Problem.class)
  ResponseEntity<?> invalid(Problem p) {
    return error(400, p.getMessage());
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<?> fields(MethodArgumentNotValidException e) {
    var f = e.getBindingResult().getFieldError();
    return error(
        400, f == null ? "Incomplete assessment." : f.getField() + " " + f.getDefaultMessage());
  }

  @ExceptionHandler({
    MethodArgumentTypeMismatchException.class,
    HttpMessageNotReadableException.class
  })
  ResponseEntity<?> format() {
    return error(400, "Check dates, whole numbers and field names.");
  }

  @ExceptionHandler(EmptyResultDataAccessException.class)
  ResponseEntity<?> missing() {
    return error(404, "Record not found.");
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<?> duplicate() {
    return error(409, "Record already exists or a reference is invalid. Refresh and try again.");
  }
}
