package com.caresync;

import com.caresync.service.Bootstrap;
import java.util.TimeZone;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class CareSync {
  @Bean
  SmartInitializingSingleton initialize(Bootstrap bootstrap) {
    return bootstrap::initialize;
  }

  public static void main(String[] args) {
    TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
    SpringApplication.run(CareSync.class, args);
  }
}
