package com.eventora.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Turns on {@code @Scheduled} jobs, such as the hourly clean-up of expired sign-in tokens. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class SchedulingConfig {}
