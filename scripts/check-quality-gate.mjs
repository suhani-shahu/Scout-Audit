if (process.env.SONAR_QUALITY_GATE !== "PASSED") { console.error("SonarQube Cloud quality gate is not recorded as PASSED."); process.exit(1); }
console.log("SonarQube Cloud quality gate: PASSED");
